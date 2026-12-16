import { Router } from 'express';
import type { Pool } from 'pg';
import type { CareUser } from '../auth/auth.types.js';
import { createSettingsService } from '../settings/settings.service.js';
import { createScoringService } from './scoring.service.js';
import { createScoringRepository, VALUE_GROUPS, type ValueGroup } from './scoring.repository.js';
import { CARE_SEGMENTS } from './scoring.constants.js';

const DEMO = true; // this learning project only reads is_demo rows
/** A sale sees only their own customers; other roles may narrow to one sale with ?sale_id=. */
const saleScope = (query: Record<string, unknown>, user: CareUser) => {
  if (user.role === 'sale') return user.saleId ?? -1;
  const id = Number(query.sale_id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

export function createScoringRouter(pool:Pool){
  const router=Router(),settings=createSettingsService(pool),scoring=createScoringService(pool);
  router.post('/scoring/recompute',async(_request,response)=>{
    const user=response.locals.user as CareUser;
    if(!['admin','boss','marketing'].includes(user.role)){response.status(403).json({error:'Vai trò hiện tại không được chấm điểm khách hàng.'});return;}
    try{const result=await scoring.recompute(await settings.load(),new Date(),true);await pool.query('INSERT INTO care_audit(actor,action,detail) VALUES($1,\'scoring.recompute\',$2::jsonb)',[user.username,JSON.stringify(result)]);response.json(result);}
    catch{response.status(500).json({error:'Không thể chấm điểm. Kiểm tra migration PostgreSQL và schema đơn hàng/lead.'});}
  });
  const repository=createScoringRepository(pool);
  router.get('/scoring/matrix',async(request,response)=>{
    try{response.json({...await repository.matrix(DEMO,saleScope(request.query,response.locals.user as CareUser)),labels:CARE_SEGMENTS});}
    catch{response.status(500).json({error:'Không thể tải phân khúc khách hàng.'});}
  });
  router.get('/scoring/customers',async(request,response)=>{
    const q=request.query,group=typeof q.group==='string'&&q.group in VALUE_GROUPS?q.group as ValueGroup:undefined;
    const segment=typeof q.segment==='string'&&(q.segment in CARE_SEGMENTS||/^prospect_(hot|warm|cold)$/.test(q.segment))?q.segment:undefined;
    const id=Number(q.id);
    try{response.json(await repository.customers(DEMO,{id:Number.isSafeInteger(id)&&id>0?id:undefined,group,segment,demand:q.demand==='yes'?true:q.demand==='no'?false:undefined,
      query:typeof q.q==='string'?q.q.trim().slice(0,100)||undefined:undefined,saleId:saleScope(q,response.locals.user as CareUser),limit:Number(q.limit)||200}));}
    catch{response.status(500).json({error:'Không thể tải danh sách khách hàng.'});}
  });
  return router;
}

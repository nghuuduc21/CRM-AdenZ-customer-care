// Automation flows: storage, the audience they act on, and running a flow once.
import type { Pool } from 'pg';
import { OPEN_LEAD_TITLES } from '../lead-scoring/lead-scoring.constants.js';
import { AUTOMATION_TASK } from '../lead-scoring/lead-scoring.workflow.js';
import { simulate, type Flow, type Member } from './automation.engine.js';

const HANDOFF = 'lead_handoff';

/** Every customer with what a flow can test: latest open lead, its score, segment, email signals. */
const MEMBERS = `
  SELECT c.customer_id::int,lo.id::int AS lead_id,c.name,COALESCE(lo.sale_id,c.sale_id)::int AS sale_id,COALESCE(lo.sale_name,c.sale_name) AS sale_name,
    i.segment_code AS segment,s.tier AS lead_tier,lo.created_at AS lead_created_at,lo.destination,
    (COALESCE(btrim(c.email_primary),'')<>'') AS has_email,
    EXISTS(SELECT 1 FROM care_opt_outs o WHERE o.customer_id=c.customer_id AND o.channel='email') AS email_opt_out,
    EXISTS(SELECT 1 FROM messages m WHERE m.is_demo=$1 AND m.customer_id=c.customer_id AND m.opened_at>=now()-interval '30 days') AS email_opened_30d,
    EXISTS(SELECT 1 FROM messages m WHERE m.is_demo=$1 AND m.customer_id=c.customer_id AND m.clicked_at>=now()-interval '30 days') AS email_clicked_30d,
    COALESCE(lo.id IS NOT NULL AND ((jsonb_typeof(lo.quotes_source)='array' AND jsonb_array_length(lo.quotes_source)>0) OR lo.quote_status IS NOT NULL
      OR EXISTS(SELECT 1 FROM activities a WHERE a.lead_id=lo.id AND a.activity_type='quote')),false) AS quote_sent
  FROM customers c
  LEFT JOIN LATERAL (SELECT l.* FROM leads l WHERE l.customer_id=c.customer_id AND l.is_demo=$1 AND l.status_title=ANY($2::text[])
    ORDER BY l.created_at DESC LIMIT 1) lo ON true
  LEFT JOIN lead_scores s ON s.lead_id=lo.id
  LEFT JOIN customer_insights i ON i.customer_id=c.customer_id AND i.is_demo=c.is_demo
  WHERE c.is_demo=$1`;

export function createAutomationRepository(pool: Pool) {
  const members = async (demo: boolean): Promise<Member[]> =>
    (await pool.query(MEMBERS, [demo, OPEN_LEAD_TITLES])).rows.map((r) => ({ ...r, lead_created_at: r.lead_created_at ? new Date(r.lead_created_at).toISOString() : null }));
  const enrolled = async (id: number) =>
    new Set((await pool.query<{ customer_id: string }>('SELECT customer_id FROM automation_enrollments WHERE automation_id=$1', [id])).rows.map((r) => Number(r.customer_id)));

  return {
    members,

    async list(demo: boolean) {
      return (await pool.query(`SELECT a.id::int,a.name,a.status,a.flow,a.created_by,a.updated_at,a.last_run_at,
          (SELECT count(*) FROM automation_enrollments e WHERE e.automation_id=a.id)::int AS enrolled,
          (SELECT count(*) FROM automation_actions x WHERE x.automation_id=a.id AND x.kind='email')::int AS emails,
          (SELECT count(*) FROM automation_actions x WHERE x.automation_id=a.id AND x.kind<>'email')::int AS tasks,
          (SELECT count(*) FROM automation_actions x JOIN care_tasks t ON t.id=x.task_id WHERE x.automation_id=a.id AND t.status='done')::int AS tasks_done
        FROM automations a WHERE a.is_demo=$1 ORDER BY a.updated_at DESC`, [demo])).rows;
    },
    async get(demo: boolean, id: number) {
      return (await pool.query('SELECT id::int,name,status,flow,last_run_at FROM automations WHERE id=$1 AND is_demo=$2', [id, demo])).rows[0] ?? null;
    },
    async create(demo: boolean, name: string, flow: Flow, actor: string) {
      return Number((await pool.query<{ id: string }>('INSERT INTO automations(name,flow,created_by,is_demo) VALUES($1,$2::jsonb,$3,$4) RETURNING id',
        [name, JSON.stringify(flow), actor, demo])).rows[0]!.id);
    },
    async update(demo: boolean, id: number, name: string, flow: Flow, status: string) {
      return (await pool.query('UPDATE automations SET name=$3,flow=$4::jsonb,status=$5,updated_at=now() WHERE id=$1 AND is_demo=$2',
        [id, demo, name, JSON.stringify(flow), status])).rowCount === 1;
    },
    async remove(demo: boolean, id: number) {
      return (await pool.query('DELETE FROM automations WHERE id=$1 AND is_demo=$2', [id, demo])).rowCount === 1;
    },

    /** Simulation on today's data; customers already in this flow are left out. */
    async preview(demo: boolean, flow: Flow, id: number | null) {
      const [all, done] = await Promise.all([members(demo), id ? enrolled(id) : Promise.resolve(new Set<number>())]);
      const result = simulate(flow, all.filter((m) => !done.has(m.customer_id)));
      return { result, already: done.size };
    },

    /**
     * Enrols the customers who match now (once per flow) and records what the flow does:
     * sale tasks and hand-offs become real tasks (due on their day); emails are scheduled actions only.
     */
    async run(demo: boolean, id: number, flow: Flow) {
      const { result } = await this.preview(demo, flow, id);
      const db = await pool.connect();
      let tasks = 0, emails = 0, assigns = 0;
      try {
        await db.query('BEGIN');
        for (const { member: m, actions } of result.per_member) {
          const e = await db.query<{ id: string }>(`INSERT INTO automation_enrollments(automation_id,customer_id,lead_id,is_demo) VALUES($1,$2,$3,$4)
            ON CONFLICT (automation_id,customer_id) DO NOTHING RETURNING id`, [id, m.customer_id, m.lead_id, demo]);
          if (!e.rowCount) continue;
          const enrollment = Number(e.rows[0]!.id);
          for (const a of actions) {
            let taskId: number | null = null;
            if (a.kind !== 'email') {
              const t = await db.query<{ id: string }>(`INSERT INTO care_tasks(customer_id,lead_id,task_kind,priority,title,detail,due_at,status,sale_id,sale_name,dedupe_key,is_demo)
                SELECT $1,$2,$3,$4,$5,$6,now()+make_interval(days=>$7),'open',$8,$9,$10,$11
                WHERE $3<>'${HANDOFF}' OR NOT EXISTS(SELECT 1 FROM care_tasks x WHERE x.lead_id=$2 AND x.task_kind='${HANDOFF}' AND x.status='open')
                RETURNING id`, [m.customer_id, m.lead_id, a.kind === 'assign' ? HANDOFF : AUTOMATION_TASK, a.kind === 'assign' ? 'high' : 'normal',
                a.kind === 'assign' ? 'Marketing giao lại' : a.text, a.kind === 'assign' ? a.text : 'Luồng chăm sóc tự động', a.day, m.sale_id, m.sale_name,
                `auto:${id}:${m.customer_id}:${a.step_id}`, demo]);
              taskId = t.rowCount ? Number(t.rows[0]!.id) : null;
              if (a.kind === 'assign') assigns += 1; else tasks += 1;
            } else emails += 1;
            await db.query(`INSERT INTO automation_actions(automation_id,enrollment_id,step_id,kind,due_at,text,task_id,is_demo)
              VALUES($1,$2,$3,$4,now()+make_interval(days=>$5),$6,$7,$8)`, [id, enrollment, a.step_id, a.kind, a.day, a.text, taskId, demo]);
          }
        }
        await db.query('UPDATE automations SET last_run_at=now() WHERE id=$1', [id]);
        await db.query('COMMIT');
        return { enrolled: result.entered, tasks, assigns, emails };
      } catch (error) {
        await db.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally { db.release(); }
    },
  };
}

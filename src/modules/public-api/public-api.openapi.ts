import { DESTINATIONS, SOURCES } from '../lead-scoring/lead-scoring.constants.js';

const error = { description: 'Lỗi', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };

export const openApi = {
  openapi: '3.1.0',
  info: {
    title: 'AdenZ Lead Scoring API (demo)',
    version: '1.0.0',
    description: 'API chấm điểm khách hàng tiềm năng trên dữ liệu CRM mô phỏng. Mọi dữ liệu trả về là dữ liệu giả lập phục vụ học tập.',
  },
  servers: [{ url: '/api/v1' }],
  security: [{ ApiKey: [] }],
  tags: [{ name: 'Leads', description: 'Lead đang mở và điểm tiềm năng' }, { name: 'Scoring', description: 'Chấm điểm một lead mới' }, { name: 'Model', description: 'Thông tin mô hình đang dùng' }],
  paths: {
    '/leads': {
      get: {
        tags: ['Leads'], summary: 'Danh sách lead đang mở, xếp theo điểm', operationId: 'listLeads',
        parameters: [
          { name: 'tier', in: 'query', schema: { type: 'string', enum: ['hot', 'warm', 'cold'] }, description: 'Lọc theo nhóm: hot (nóng), warm (ấm), cold (nguội)' },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
        ],
        responses: { 200: { description: 'OK', content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'array', items: { $ref: '#/components/schemas/ScoredLead' } } } } } } }, 401: error, 429: error },
      },
    },
    '/leads/{id}/score': {
      get: {
        tags: ['Leads'], summary: 'Điểm và lý do của một lead', operationId: 'getLeadScore',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK', content: { 'application/json': { schema: { $ref: '#/components/schemas/Score' } } } }, 401: error, 404: error },
      },
    },
    '/score': {
      post: {
        tags: ['Scoring'], summary: 'Chấm điểm một lead mới (không lưu)', operationId: 'scoreLead',
        description: 'Dùng khi CRM vừa nhận lead mới: gửi thông tin lead, nhận xác suất chốt đơn trong 90 ngày, nhóm ưu tiên và lý do.',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LeadInput' }, example: { source_name: 'Khách cũ giới thiệu', destination: 'Nhật Bản', pax_count: 4, budget_per_pax: 30000000, months_ahead: 2, response_minutes: 10, touches: 2, replied: true, quote_sent: true, lead_age_days: 5 } } } },
        responses: { 200: { description: 'OK', content: { 'application/json': { schema: { $ref: '#/components/schemas/Score' } } } }, 400: error, 401: error, 403: error },
      },
    },
    '/model': {
      get: {
        tags: ['Model'], summary: 'Mô hình đang dùng và độ chính xác', operationId: 'getModel',
        responses: { 200: { description: 'OK', content: { 'application/json': { schema: { $ref: '#/components/schemas/Model' } } } }, 401: error },
      },
    },
  },
  components: {
    securitySchemes: { ApiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key', description: 'Tạo trong Cài đặt → API (chỉ Quản trị). Key chỉ hiện một lần.' } },
    schemas: {
      Error: { type: 'object', properties: { error: { type: 'string' } } },
      Factor: { type: 'object', properties: { key: { type: 'string' }, label: { type: 'string' }, impact: { type: 'number', description: 'Đóng góp vào log-odds so với lead trung bình; dương là tăng khả năng chốt' } } },
      Score: {
        type: 'object',
        properties: {
          probability: { type: 'number', description: 'Xác suất đặt tour trong 90 ngày kể từ khi nhận lead' },
          score: { type: 'integer', minimum: 0, maximum: 100 },
          tier: { type: 'string', enum: ['hot', 'warm', 'cold'] },
          expected_revenue: { type: 'number', description: 'Xác suất × số khách × ngân sách/khách (VND)' },
          factors: { type: 'array', items: { $ref: '#/components/schemas/Factor' } },
          next_action: { type: 'string' },
        },
      },
      ScoredLead: {
        allOf: [{ $ref: '#/components/schemas/Score' }, {
          type: 'object',
          properties: { id: { type: 'integer' }, code: { type: 'string' }, status: { type: 'string' }, source_name: { type: 'string' }, destination: { type: 'string' }, pax_count: { type: 'integer' }, sale_name: { type: 'string' }, created_at: { type: 'string', format: 'date-time' } },
        }],
      },
      LeadInput: {
        type: 'object', required: ['source_name', 'destination'],
        properties: {
          source_name: { type: 'string', enum: Object.keys(SOURCES) },
          destination: { type: 'string', enum: Object.keys(DESTINATIONS) },
          pax_count: { type: 'integer', minimum: 1, default: 2 },
          budget_per_pax: { type: 'integer', description: 'VND; mặc định là giá tour tham khảo' },
          months_ahead: { type: 'integer', minimum: 0, maximum: 24, default: 2, description: 'Bao nhiêu tháng nữa khách dự định đi' },
          response_minutes: { type: ['integer', 'null'], description: 'Sale phản hồi sau bao nhiêu phút; null nếu chưa liên hệ' },
          touches: { type: 'integer', minimum: 0, description: 'Số lần sale đã chăm sóc' },
          replied: { type: 'boolean' }, quote_sent: { type: 'boolean' }, meeting: { type: 'boolean' },
          email_opened: { type: 'boolean' }, email_clicked: { type: 'boolean' },
          prior_orders: { type: 'integer', minimum: 0, default: 0 },
          lead_age_days: { type: 'integer', minimum: 0, default: 3 },
          has_phone: { type: 'boolean', default: true },
        },
      },
      Model: {
        type: 'object',
        properties: {
          id: { type: 'integer' }, algorithm: { type: 'string' }, trained_at: { type: 'string', format: 'date-time' },
          roc_auc: { type: 'number' }, rules_roc_auc: { type: 'number' }, base_rate: { type: 'number' },
          top20_capture: { type: 'number', description: 'Tỷ lệ đơn nằm trong 20% lead điểm cao nhất (tập kiểm tra)' },
          thresholds: { type: 'object', properties: { hot: { type: 'number' }, warm: { type: 'number' } } },
          factors: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, odds_ratio: { type: 'number' } } } },
        },
      },
    },
  },
};

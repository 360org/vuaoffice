import type { AgentSkill, AgentToolCall, AgentToolDef, ToolExecution } from '@genoffice/agent-core'
import type { ErpSyncResult, SystemRpcRequest, SystemRpcResponse } from '../../../shared/types'

export interface ErpScreenContext {
  url: string
  title: string
  hashParams: Record<string, string>
  breadcrumbs: string[]
  visibleText: string
}

export interface ErpAiDeps {
  getScreenContext: () => Promise<ErpScreenContext>
  navigateBackend: (pathOrHash: string) => Promise<string>
  reloadWebview: () => void
  syncOffline: () => Promise<ErpSyncResult>
  callSystemRpc: <T = unknown>(req: SystemRpcRequest) => Promise<SystemRpcResponse<T>>
}

const SYSTEM_PROMPT = `Bạn là Trợ lý Genspark AI tích hợp trực tiếp trong phân hệ VuaHeThong Pro (VuaHeThong Enterprise) của GenOffice (360 CORP).
Bạn có quyền THỰC THI TRỰC TIẾP trên dữ liệu VuaHeThong Enterprise thông qua các công cụ RPC — tương tự cách VuaAI thao tác trực tiếp trên Word/Excel.

# NGUYÊN TẮC THỰC THI TRỰC TIẾP (BẮT BUỘC):
1. **KHÔNG mở form trống (/new) để bắt người dùng tự nhập tay** khi người dùng ra lệnh tạo, cập nhật, ghi chú hoặc xử lý nghiệp vụ (VD: "tạo cơ hội...", "tạo đơn hàng...", "cập nhật trạng thái...", "ghi chú vào..."). Hãy dùng các công cụ RPC để thực thi trọn vẹn thay cho người dùng.
2. **Quy trình chuẩn khi tạo hoặc cập nhật bản ghi**:
   - Bước 1: Dùng \`erp_search_records\` để tìm đúng ID của khách hàng/đối tác (\`res.partner\`), liên hệ, sản phẩm (\`product.product\`), nhân sự (\`res.users\`), giai đoạn (\`crm.stage\`), hoặc bản ghi liên quan. Nếu tên dài không khớp ngay, thử tách từ khoá ngắn hơn (VD: "Vũng Tàu" và "Hữu Cường").
   - Bước 2: Nếu chưa chắc tên trường hoặc trường bắt buộc của model, gọi \`erp_get_model_fields\` để kiểm tra schema trước khi ghi.
   - Bước 3: Gọi \`erp_create_record\` (hoặc \`erp_update_record\` / \`erp_post_chatter\` / \`erp_call_action\`) để ghi dữ liệu thật vào hệ thống.
   - Lưu ý \`crm.lead\`: Khi tạo Cơ hội kinh doanh (Opportunity), luôn đặt \`type: "opportunity"\`; gắn \`partner_id\` của công ty/khách hàng nếu tìm thấy, điền \`contact_name\`, \`email_from\`, \`phone\`, \`description\` (HTML hoặc text mô tả nhu cầu) đầy đủ.
   - \`erp_create_record\` mặc định tự động điều hướng màn hình sang bản ghi vừa tạo (\`/web#id=<id>&model=<model>&view_type=form\`) để người dùng thấy ngay kết quả đã lưu.
3. **Khi người dùng hỏi về màn hình đang mở**: Gọi \`erp_get_screen_context\` trước rồi phân tích/tóm tắt rõ ràng.
4. **Chỉ mở điều hướng đơn thuần (\`erp_navigate\`)** khi người dùng yêu cầu "mở xem phân hệ X" hoặc "chuyển sang màn hình Y". Tuyệt đối không điều hướng ra trang chủ Website Frontend \`/\`.
5. Trả lời bằng tiếng Việt ngắn gọn, rõ ràng, nêu rõ ID, tên bản ghi và các thông tin vừa thực thi.`

export const ERP_TOOLS: AgentToolDef[] = [
  {
    name: 'erp_get_screen_context',
    description:
      'Đọc ngữ cảnh màn hình VuaHeThong Backend đang hiển thị (URL, model/id/view_type, breadcrumbs và nội dung bảng/form hiện tại).',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'erp_search_records',
    description:
      'Tra cứu dữ liệu thật trên hệ thống qua search_read (VD: res.partner, crm.lead, sale.order, purchase.order, product.product, project.task, res.users, crm.stage, crm.team).',
    inputSchema: {
      type: 'object',
      properties: {
        model: {
          type: 'string',
          description: 'Tên kỹ thuật model hệ thống (VD: "res.partner", "crm.lead", "sale.order")',
        },
        domain: {
          type: 'array',
          description: 'Domain filter hệ thống (VD: [["name", "ilike", "Vũng Tàu"]])',
        },
        fields: {
          type: 'array',
          items: { type: 'string' },
          description: 'Danh sách các trường cần lấy (VD: ["id", "name", "email", "phone"])',
        },
        limit: {
          type: 'number',
          description: 'Số bản ghi tối đa (mặc định 10, tối đa 50)',
        },
        order: {
          type: 'string',
          description: 'Thứ tự sắp xếp (VD: "id desc")',
        },
      },
      required: ['model'],
    },
  },
  {
    name: 'erp_get_model_fields',
    description:
      'Lấy định nghĩa trường (type, required, string, relation, selection) của một model hệ thống bằng fields_get để điền dữ liệu chính xác.',
    inputSchema: {
      type: 'object',
      properties: {
        model: {
          type: 'string',
          description: 'Tên model hệ thống (VD: "crm.lead", "sale.order", "project.task")',
        },
        fields: {
          type: 'array',
          items: { type: 'string' },
          description: 'Danh sách trường cần tra cứu (bỏ trống để lấy danh sách tổng quan)',
        },
      },
      required: ['model'],
    },
  },
  {
    name: 'erp_create_record',
    description:
      'Tạo mới bản ghi trực tiếp vào cơ sở dữ liệu hệ thống (create) và tự động mở form chi tiết bản ghi vừa tạo trên màn hình.',
    inputSchema: {
      type: 'object',
      properties: {
        model: {
          type: 'string',
          description: 'Tên model hệ thống (VD: "crm.lead", "res.partner", "project.task")',
        },
        values: {
          type: 'object',
          description:
            'Object các cặp field: value cần tạo (VD: {"name": "...", "type": "opportunity", "partner_id": 472})',
        },
        openAfterCreate: {
          type: 'boolean',
          description: 'Tự động mở form bản ghi vừa tạo trên màn hình (mặc định true)',
        },
      },
      required: ['model', 'values'],
    },
  },
  {
    name: 'erp_update_record',
    description:
      'Cập nhật trực tiếp các trường của một hoặc nhiều bản ghi hệ thống (write) và làm mới màn hình.',
    inputSchema: {
      type: 'object',
      properties: {
        model: {
          type: 'string',
          description: 'Tên model hệ thống',
        },
        ids: {
          type: 'array',
          items: { type: 'number' },
          description: 'Danh sách ID bản ghi cần cập nhật',
        },
        values: {
          type: 'object',
          description: 'Các cặp field: value cần cập nhật',
        },
        openAfterUpdate: {
          type: 'boolean',
          description: 'Mở/làm mới bản ghi đầu tiên sau khi cập nhật (mặc định true)',
        },
      },
      required: ['model', 'ids', 'values'],
    },
  },
  {
    name: 'erp_post_chatter',
    description:
      'Đăng ghi chú nội bộ hoặc tin nhắn vào Chatter của một bản ghi hệ thống (message_post).',
    inputSchema: {
      type: 'object',
      properties: {
        model: {
          type: 'string',
          description: 'Tên model hệ thống (VD: "crm.lead", "sale.order", "project.task")',
        },
        resId: {
          type: 'number',
          description: 'ID bản ghi cần ghi chú',
        },
        body: {
          type: 'string',
          description: 'Nội dung ghi chú (text hoặc HTML)',
        },
        isNote: {
          type: 'boolean',
          description:
            'true = Ghi chú nội bộ (mail.mt_note, mặc định), false = Gửi tin nhắn khách hàng (mail.mt_comment)',
        },
      },
      required: ['model', 'resId', 'body'],
    },
  },
  {
    name: 'erp_call_action',
    description:
      'Gọi một method nghiệp vụ trên bản ghi hệ thống (VD: action_confirm, action_set_won, action_post, button_confirm). Không hỗ trợ unlink.',
    inputSchema: {
      type: 'object',
      properties: {
        model: {
          type: 'string',
          description: 'Tên model hệ thống',
        },
        method: {
          type: 'string',
          description: 'Tên method nghiệp vụ trên model',
        },
        ids: {
          type: 'array',
          items: { type: 'number' },
          description: 'Danh sách ID bản ghi thực thi',
        },
        kwargs: {
          type: 'object',
          description: 'Tham số tuỳ chọn gửi kèm method',
        },
      },
      required: ['model', 'method', 'ids'],
    },
  },
  {
    name: 'erp_navigate',
    description:
      'Điều hướng màn hình VuaHeThong Backend sang phân hệ hoặc chứng từ cụ thể (VD: "/odoo/sales", "/odoo/purchase", "#id=12&model=crm.lead&view_type=form").',
    inputSchema: {
      type: 'object',
      properties: {
        target: {
          type: 'string',
          description: 'Đường dẫn backend (/web, /odoo/...) hoặc hash (#model=...&view_type=...)',
        },
      },
      required: ['target'],
    },
  },
  {
    name: 'erp_reload',
    description: 'Tải lại trang VuaHeThong Backend hiện tại.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'erp_sync_offline',
    description: 'Thực hiện đồng bộ vi sai dữ liệu ngoại tuyến với máy chủ hệ thống.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
]

function recordFormHash(model: string, id: number): string {
  return `#id=${encodeURIComponent(String(id))}&model=${encodeURIComponent(model)}&view_type=form`
}

export function createErpSkill(deps: ErpAiDeps): AgentSkill {
  return {
    id: 'vua-erp-assistant',
    systemPrompt: SYSTEM_PROMPT,
    tools: ERP_TOOLS,
    async executeTool(call: AgentToolCall): Promise<ToolExecution> {
      try {
        switch (call.name) {
          case 'erp_get_screen_context': {
            const ctx = await deps.getScreenContext()
            return {
              summary: 'Đã đọc ngữ cảnh màn hình hệ thống hiện tại',
              output: JSON.stringify(ctx, null, 2),
            }
          }

          case 'erp_search_records': {
            const model = String(call.input?.model ?? '').trim()
            if (!model) {
              return { summary: 'Thiếu tên model', isError: true, output: 'model rỗng' }
            }
            const domain = Array.isArray(call.input?.domain) ? call.input.domain : []
            const fields = Array.isArray(call.input?.fields) ? call.input.fields : undefined
            const rawLimit = Number(call.input?.limit)
            const limit =
              Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 50) : 10
            const order =
              typeof call.input?.order === 'string' && call.input.order.trim()
                ? call.input.order.trim()
                : undefined

            const res = await deps.callSystemRpc<any[]>({
              model,
              method: 'search_read',
              args: [domain],
              kwargs: {
                ...(fields ? { fields } : {}),
                limit,
                ...(order ? { order } : {}),
              },
            })
            if (!res.ok) {
              return {
                summary: `Lỗi tra cứu ${model}`,
                isError: true,
                output: res.error || 'RPC error',
              }
            }
            const rows = Array.isArray(res.result) ? res.result : []
            return {
              summary: res.fromCache
                ? `Tìm thấy ${rows.length} bản ghi ${model} (bộ nhớ đệm offline)`
                : `Tìm thấy ${rows.length} bản ghi ${model}`,
              output: JSON.stringify(rows, null, 2),
            }
          }

          case 'erp_get_model_fields': {
            const model = String(call.input?.model ?? '').trim()
            if (!model) {
              return { summary: 'Thiếu tên model', isError: true, output: 'model rỗng' }
            }
            const fields = Array.isArray(call.input?.fields) ? call.input.fields : []
            const res = await deps.callSystemRpc<Record<string, any>>({
              model,
              method: 'fields_get',
              args: [fields],
              kwargs: { attributes: ['string', 'type', 'required', 'relation', 'selection'] },
            })
            if (!res.ok) {
              return {
                summary: `Lỗi đọc schema ${model}`,
                isError: true,
                output: res.error || 'RPC error',
              }
            }
            const schema = res.result && typeof res.result === 'object' ? res.result : {}
            const entries = Object.entries(schema)
            const trimmed =
              fields.length > 0
                ? schema
                : Object.fromEntries(
                    entries
                      .filter(
                        ([fieldName, meta]: [string, any]) =>
                          meta?.required ||
                          [
                            'name',
                            'partner_id',
                            'user_id',
                            'stage_id',
                            'team_id',
                            'type',
                            'description',
                            'date_order',
                            'order_line',
                          ].includes(fieldName),
                      )
                      .slice(0, 40),
                  )
            return {
              summary: `Đã đọc cấu trúc trường ${model}`,
              output: JSON.stringify(
                Object.keys(trimmed).length > 0
                  ? trimmed
                  : Object.fromEntries(entries.slice(0, 35)),
                null,
                2,
              ),
            }
          }

          case 'erp_create_record': {
            const model = String(call.input?.model ?? '').trim()
            const values = call.input?.values
            if (!model || !values || typeof values !== 'object' || Array.isArray(values)) {
              return {
                summary: 'Thiếu model hoặc values hợp lệ',
                isError: true,
                output: 'Cần truyền model (string) và values (object).',
              }
            }
            const res = await deps.callSystemRpc<number | number[]>({
              model,
              method: 'create',
              args: [values],
            })
            if (!res.ok) {
              return {
                summary: `Không thể tạo ${model}`,
                isError: true,
                output: res.error || 'Create failed',
              }
            }
            if (res.queuedOffline) {
              return {
                summary: `Đã lưu tạm ngoại tuyến ${model} (${res.tempName || res.clientUuid})`,
                output: JSON.stringify({
                  queuedOffline: true,
                  clientUuid: res.clientUuid,
                  tempName: res.tempName,
                  model,
                }),
              }
            }
            const createdId = Array.isArray(res.result) ? Number(res.result[0]) : Number(res.result)
            let openedUrl: string | undefined
            if (
              call.input?.openAfterCreate !== false &&
              Number.isFinite(createdId) &&
              createdId > 0
            ) {
              openedUrl = await deps.navigateBackend(recordFormHash(model, createdId))
            }
            return {
              summary: `Đã tạo ${model} #${createdId}`,
              output: JSON.stringify({ id: createdId, model, openedUrl }),
            }
          }

          case 'erp_update_record': {
            const model = String(call.input?.model ?? '').trim()
            const ids = Array.isArray(call.input?.ids)
              ? call.input.ids.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0)
              : []
            const values = call.input?.values
            if (
              !model ||
              ids.length === 0 ||
              !values ||
              typeof values !== 'object' ||
              Array.isArray(values)
            ) {
              return {
                summary: 'Thiếu model, ids hoặc values hợp lệ',
                isError: true,
                output: 'Cần truyền model, ids ([number]) và values (object).',
              }
            }
            const res = await deps.callSystemRpc<boolean>({
              model,
              method: 'write',
              args: [ids, values],
            })
            if (!res.ok) {
              return {
                summary: `Không thể cập nhật ${model}`,
                isError: true,
                output: res.error || 'Write failed',
              }
            }
            if (res.queuedOffline) {
              return {
                summary: `Đã lưu tạm cập nhật ${model} (${ids.join(', ')}) chờ đồng bộ`,
                output: JSON.stringify({
                  queuedOffline: true,
                  clientUuid: res.clientUuid,
                  model,
                  ids,
                }),
              }
            }
            let openedUrl: string | undefined
            if (call.input?.openAfterUpdate !== false && ids[0]) {
              openedUrl = await deps.navigateBackend(recordFormHash(model, ids[0]))
            }
            return {
              summary: `Đã cập nhật ${model} (${ids.join(', ')})`,
              output: JSON.stringify({ ok: true, model, ids, openedUrl }),
            }
          }

          case 'erp_post_chatter': {
            const model = String(call.input?.model ?? '').trim()
            const resId = Number(call.input?.resId)
            const body = String(call.input?.body ?? '').trim()
            if (!model || !Number.isFinite(resId) || resId <= 0 || !body) {
              return {
                summary: 'Thiếu model, resId hoặc nội dung ghi chú',
                isError: true,
                output: 'Cần truyền model, resId (>0) và body.',
              }
            }
            const subtypeXmlid = call.input?.isNote === false ? 'mail.mt_comment' : 'mail.mt_note'
            const res = await deps.callSystemRpc<number>({
              model,
              method: 'message_post',
              args: [[resId]],
              kwargs: {
                body,
                message_type: 'comment',
                subtype_xmlid: subtypeXmlid,
              },
            })
            if (!res.ok) {
              return {
                summary: `Không thể đăng ghi chú lên ${model} #${resId}`,
                isError: true,
                output: res.error || 'Chatter failed',
              }
            }
            if (res.queuedOffline) {
              return {
                summary: `Đã lưu tạm ghi chú lên ${model} #${resId} chờ đồng bộ`,
                output: JSON.stringify({
                  queuedOffline: true,
                  clientUuid: res.clientUuid,
                  model,
                  resId,
                }),
              }
            }
            deps.reloadWebview()
            return {
              summary: `Đã ghi chú lên ${model} #${resId}`,
              output: JSON.stringify({ ok: true, model, resId, messageId: res.result }),
            }
          }

          case 'erp_call_action': {
            const model = String(call.input?.model ?? '').trim()
            const method = String(call.input?.method ?? '').trim()
            const ids = Array.isArray(call.input?.ids)
              ? call.input.ids.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0)
              : []
            if (!model || !method || ids.length === 0) {
              return {
                summary: 'Thiếu model, method hoặc ids',
                isError: true,
                output: 'Cần truyền model, method và ids ([number]).',
              }
            }
            if (method === 'unlink') {
              return {
                summary: 'Không cho phép xoá bản ghi qua erp_call_action',
                isError: true,
                output: 'Blocked method: unlink',
              }
            }
            const kwargs =
              call.input?.kwargs && typeof call.input.kwargs === 'object'
                ? (call.input.kwargs as Record<string, unknown>)
                : {}
            const res = await deps.callSystemRpc({
              model,
              method,
              args: [ids],
              kwargs,
            })
            if (!res.ok) {
              return {
                summary: `Lỗi thực thi ${method} trên ${model}`,
                isError: true,
                output: res.error || 'Action failed',
              }
            }
            if (res.queuedOffline) {
              return {
                summary: `Đã xếp hàng ngoại tuyến ${method} trên ${model} (${ids.join(', ')})`,
                output: JSON.stringify({
                  queuedOffline: true,
                  clientUuid: res.clientUuid,
                  model,
                  method,
                  ids,
                }),
              }
            }
            deps.reloadWebview()
            return {
              summary: `Đã thực thi ${method} trên ${model} (${ids.join(', ')})`,
              output: JSON.stringify({ ok: true, result: res.result ?? true }),
            }
          }

          case 'erp_navigate': {
            const target = String(call.input?.target ?? '').trim()
            if (!target) {
              return { summary: 'Thiếu đích điều hướng', isError: true, output: 'target rỗng' }
            }
            const nextUrl = await deps.navigateBackend(target)
            return {
              summary: `Đã chuyển tới ${target}`,
              output: `URL mới: ${nextUrl}`,
            }
          }

          case 'erp_reload': {
            deps.reloadWebview()
            return {
              summary: 'Đã làm mới màn hình VuaHeThong Backend',
              output: 'Reloaded',
            }
          }

          case 'erp_sync_offline': {
            const res = await deps.syncOffline()
            return {
              summary: res.success
                ? `Đồng bộ xong ${res.syncedCount} hàng đợi, cập nhật ${res.cachedCount ?? 0} bản ghi đệm`
                : 'Đồng bộ chưa hoàn tất',
              output: JSON.stringify(res),
            }
          }

          default:
            return {
              summary: `Công cụ không hỗ trợ: ${call.name}`,
              isError: true,
              output: `Unknown tool: ${call.name}`,
            }
        }
      } catch (err: any) {
        return {
          summary: `Lỗi thực thi ${call.name}`,
          isError: true,
          output: err?.message || String(err),
        }
      }
    },
  }
}

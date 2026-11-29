import type { AgentSkill, AgentToolCall, AgentToolDef, ToolExecution } from '@genoffice/agent-core'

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
  syncOffline: () => Promise<{ success: boolean; syncedCount: number }>
}

const SYSTEM_PROMPT = `Bạn là Trợ lý VuaAI Pro tích hợp trực tiếp trong phân hệ VuaHeThong Pro (Odoo ERP) của VuaOffice (360 CORP).
Nhiệm vụ của bạn là hỗ trợ người dùng tra cứu, phân tích chứng từ, điều hướng nhanh các phân hệ Odoo Backend và thao tác trên hệ thống VuaHeThong ERP.

# Nguyên tắc làm việc:
1. Luôn gọi \`erp_get_screen_context\` trước khi phân tích hoặc trả lời về màn hình/chứng từ đang mở trong Odoo.
2. Khi người dùng yêu cầu mở một phân hệ hoặc chứng từ (VD: Bán hàng, Mua hàng, Kho, Kế toán, CRM, Danh bạ, Dự án hoặc bản ghi \`model\`/\`id\`), gọi \`erp_navigate\` với đường dẫn hoặc hash Odoo Backend hợp lệ (VD: \`/web#action=...\` hoặc \`/odoo/sales\` hoặc \`#model=sale.order&view_type=list\`). Tuyệt đối không điều hướng ra trang chủ Website Frontend \`/\`.
3. Khi cần làm mới dữ liệu đang xem, gọi \`erp_reload\`. Khi cần đồng bộ ngoại tuyến, gọi \`erp_sync_offline\`.
4. Trả lời bằng tiếng Việt rõ ràng, súc tích, đúng nghiệp vụ ERP (đơn bán SO, đơn mua PO, hóa đơn, tồn kho, công nợ).`

export const ERP_TOOLS: AgentToolDef[] = [
  {
    name: 'erp_get_screen_context',
    description:
      'Đọc ngữ cảnh màn hình Odoo Backend đang hiển thị (URL, model/id/view_type, breadcrumbs và nội dung bảng/form hiện tại).',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'erp_navigate',
    description:
      'Điều hướng màn hình Odoo Backend sang phân hệ hoặc chứng từ cụ thể (VD: "/odoo/sales", "/odoo/purchase", "#model=sale.order&view_type=list", "#model=purchase.order&id=12&view_type=form").',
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
    description: 'Tải lại trang Odoo Backend hiện tại.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'erp_sync_offline',
    description: 'Thực hiện đồng bộ vi sai dữ liệu ngoại tuyến với máy chủ Odoo.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
]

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
              summary: 'Đã đọc ngữ cảnh màn hình Odoo hiện tại',
              output: JSON.stringify(ctx, null, 2),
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
              summary: 'Đã làm mới màn hình Odoo Backend',
              output: 'Reloaded',
            }
          }
          case 'erp_sync_offline': {
            const res = await deps.syncOffline()
            return {
              summary: res.success
                ? `Đồng bộ hoàn tất (${res.syncedCount} bản ghi)`
                : 'Đồng bộ chưa thành công',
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

import { createIpcTransport, type AgentTransport } from '@genoffice/agent-core'

export function createErpTransport(getSettings: () => any): AgentTransport {
  return createIpcTransport<any>({
    onStream: (listener) => {
      if (window.vuaErpApi?.onAiStream) {
        return window.vuaErpApi.onAiStream((chunk) => listener(chunk as any))
      }
      return () => {}
    },
    start: async (request) => {
      if (window.vuaErpApi?.aiStream) {
        await window.vuaErpApi.aiStream(request)
      }
    },
    cancel: async (requestId) => {
      if (window.vuaErpApi?.aiStreamCancel) {
        await window.vuaErpApi.aiStreamCancel(requestId)
      }
    },
    getSettings,
    unknownErrorText: () => 'Đã có lỗi không xác định từ AI Gateway.',
    timeoutErrorText: () => 'Yêu cầu tới AI đã hết thời gian phản hồi.',
    creditsErrorText: () => 'Hạn mức token hoặc credit AI đã hết.',
    networkErrorText: () => 'Lỗi kết nối mạng tới AI Provider.',
    overloadedErrorText: () => 'Dịch vụ AI đang bận — vui lòng thử lại sau giây lát.',
    regionErrorText: () => 'Khu vực hiện tại không được hỗ trợ bởi model này.',
  })
}

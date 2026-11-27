export {
  configureErpRuntime,
  initErpBackend,
  createErpView,
  startErpStandalone,
} from './erp-main'

import { startErpStandalone } from './erp-main'

if (process.env.ERP_STANDALONE === 'true') {
  startErpStandalone()
}

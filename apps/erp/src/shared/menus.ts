/** One node of the system's backend menu tree, normalised across v16–v20+. */
export interface SystemMenuNode {
  id: number
  name: string
  /** id of the top-level app this menu belongs to */
  appId: number
  actionId?: number
  actionModel?: string
  actionPath?: string
  /** data: URL of the app icon (top-level apps only) */
  iconUrl?: string
  children: SystemMenuNode[]
}

export interface SystemMenusResult {
  ok: boolean
  apps: SystemMenuNode[]
  fromCache?: boolean
  error?: string
}

/** Shape of a node from the webclient menu service's `getMenuAsTree('root')` (v16+). */
export interface WebclientMenuNode {
  id: number | string
  name?: string
  actionID?: number | false
  actionModel?: string | false
  actionPath?: string | false
  webIconData?: string | false
  webIconDataMimetype?: string | false
  childrenTree?: WebclientMenuNode[]
}

/**
 * Normalise the webclient's own menu tree. It is already translated to the user's
 * language and filtered by their access rights — the exact tree the native navbar
 * draws — so the header never drifts from what the instance shows.
 */
export function buildMenuTreeFromWebclient(
  root: WebclientMenuNode | null | undefined,
): SystemMenuNode[] {
  if (!root || !Array.isArray(root.childrenTree)) return []
  const conv = (n: WebclientMenuNode, appId: number, depth: number): SystemMenuNode | undefined => {
    const id = Number(n.id)
    if (!Number.isFinite(id) || depth > 6) return undefined
    const icon =
      depth === 0 && typeof n.webIconData === 'string' && n.webIconData
        ? n.webIconData.startsWith('data:')
          ? n.webIconData
          : `data:${n.webIconDataMimetype || 'image/png'};base64,${n.webIconData}`
        : undefined
    return {
      id,
      name: String(n.name ?? ''),
      appId,
      ...(typeof n.actionID === 'number' && n.actionID > 0 ? { actionId: n.actionID } : {}),
      ...(typeof n.actionModel === 'string' && n.actionModel ? { actionModel: n.actionModel } : {}),
      ...(typeof n.actionPath === 'string' && n.actionPath ? { actionPath: n.actionPath } : {}),
      ...(icon ? { iconUrl: icon } : {}),
      children: (n.childrenTree ?? [])
        .map((c) => conv(c, appId, depth + 1))
        .filter((c): c is SystemMenuNode => !!c),
    }
  }
  return root.childrenTree
    .map((app) => conv(app, Number(app.id), 0))
    .filter((n): n is SystemMenuNode => !!n)
}

/** first node (self or descendant, depth-first) that carries an action — what clicking it opens */
export function firstActionable(node: SystemMenuNode): SystemMenuNode | undefined {
  if (node.actionId) return node
  for (const child of node.children) {
    const hit = firstActionable(child)
    if (hit) return hit
  }
  return undefined
}

/** Fallback route when the menu service is unavailable; `/web#…` is understood by v16–v20+. */
export function menuTargetHash(node: SystemMenuNode): string | undefined {
  const target = firstActionable(node)
  if (!target?.actionId) return undefined
  return `#menu_id=${target.appId}&action=${target.actionId}`
}

export type MenuIconKey =
  | 'clock' | 'history' | 'dashboard' | 'chart' | 'gear' | 'ticket' | 'funnel' | 'bag' | 'invoice'
  | 'cart' | 'coins' | 'box' | 'truck' | 'factory' | 'users' | 'badge' | 'tasks' | 'calendar'
  | 'chat' | 'megaphone' | 'globe' | 'book' | 'doc' | 'sparkle' | 'user' | 'device' | 'route' | 'shield'
  | 'money' | 'home' | 'search' | 'link' | 'database' | 'target' | 'star' | 'pin' | 'broom' | 'archive'
  | 'gift' | 'list'

// First match wins, so specific meanings sit above broad ones ("Báo cáo bán hàng" → chart, not cart).
// Patterns run on diacritic-free lowercase text, against the menu name first, then its action model.
const MENU_ICON_RULES: Array<[MenuIconKey, RegExp]> = [
  ['home', /trang chu|^home$/],
  ['search', /tim kiem|^search/],
  ['link', /lien ket|\blink|chia se|\bshare/],
  ['dashboard', /bang thong tin/],
  ['database', /co so du lieu|database/],
  ['broom', /lam sach|clean|dedup|trung lap|tai che|recycle/],
  ['archive', /luu tru|archive/],
  ['pin', /geofence|dia diem|vi tri|location|khu vuc|\barea|ban do|\bmap\b/],
  ['gift', /vong quay|lucky|wheel|qua tang|loyalty|khuyen mai|coupon|voucher|giam gia|may man/],
  ['target', /muc tieu|\bgoal|\bkpi|\bokr/],
  ['star', /danh gia|appraisal|review|rating/],
  ['coins', /phieu luong|payslip/],
  ['book', /graduation|slides|hoc hoi|dao tao|training|learning|khoa hoc|course/],
  ['clock', /chuyen can|cham cong|timesheet|gio lam|attendance|diem danh|analytic\.line/],
  ['history', /lich su|history|nhat ky/],
  ['dashboard', /tong quan|overview|dashboard|bang dieu khien/],
  ['chart', /bar.?chart|line.?chart|pie.?chart|bao cao|report|phan tich|analysis|thong ke|statistic/],
  ['gear', /cau hinh|config|setting|thiet lap|cai dat|^quan ly$/],
  ['shield', /bao mat|security|phan quyen|quyen truy|access|\brole|\bacl\b|ir\.rule/],
  ['route', /dinh tuyen|phuong tien|\bnguon|\butm|routing|router|ket noi|connect|tich hop|integration|\bapi\b|gateway|webhook|provider|endpoint/],
  ['user', /nguoi dung|\buser|tai khoan nguoi|quan tri vien|res\.users/],
  ['device', /thiet bi|device|may tram|terminal|iot|printer|may in|kiosk|ki-?ot/],
  ['ticket', /phieu|ticket|helpdesk|ho tro|support/],
  ['funnel', /pipeline|co hoi|tiem nang|\blead|crm/],
  ['bag', /mua hang|purchase|nha cung cap|vendor|supplier/],
  ['invoice', /hoa don|invoice|ke toan|account|thanh toan|payment|so cai|journal/],
  ['cart', /shopping|\bshop\b|ban hang|don hang|bao gia|sale|order|quotation|diem ban|\bpos\b/],
  ['coins', /money|dollar|usd|chi phi|expense|hoa hong|commission|luong|payroll|ngan sach|budget/],
  ['money', /goi dang ky|muc dung|usage|cong no|thu chi|tien te|currency|bang gia|pricelist|goi dich vu|subscription|billing/],
  ['box', /ung dung|\bapps?\b|module|san pham|product|catalog|danh muc/],
  ['truck', /truck|car\b|fleet|vehicle|\bxe\b|\bkho\b|ton kho|stock|inventory|van chuyen|giao hang|delivery|picking|warehouse/],
  ['factory', /repair|sua chua|san xuat|mrp|manufactur|bao tri|maintenance/],
  ['users', /\busers?\b|\bgroup|address.?book|khach hang|lien he|contact|partner|doi tac|customer|khach truy cap|visitor|profile|tham gia|participation|\bnhom\b|team|res\.partner/],
  ['badge', /holiday|ung vien|applicant|candidate|nhan vien|employee|nhan su|\bhr\b|tuyen dung|recruit|nghi phep|leave|phong.?ban|department|tu van vien|operator/],
  ['tasks', /du an|project|nhiem vu|cong viec|task|viec can lam|todo|phe duyet|approv/],
  ['calendar', /calendar|\blich\b|calendar|cuoc hen|appointment|hoat dong|activit|event|su kien|ke hoach|planning|ca lam|\bshift/],
  ['chat', /zalo|whatsapp|telegram|livechat|thao luan|\bkenh\b|discuss|channel|tin nhan|chat|message|hoi thoai|\bphien\b|session|cau hoi|question/],
  ['globe', /website|trang web|blog|forum|whois|ten mien|domain/],
  ['megaphone', /social|email|marketing|chien dich|campaign|sms|khao sat|survey|mailing/],
  ['book', /kien thuc|knowledge|huong dan|elearning|khoa hoc|course/],
  ['doc', /file|^trang$|tai lieu|document|hop dong|contract|\bsign|ky so|bien ban|phu luc|van ban|bai viet|\bpost|article/],
  ['sparkle', /\bai\b|tri tue|agent|assistant|tro ly/],
]

const fold = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()

function matchIcon(text: string): MenuIconKey | undefined {
  return text ? MENU_ICON_RULES.find(([, re]) => re.test(text))?.[0] : undefined
}

/**
 * Icon that matches what a menu means — derived, so any menu on any instance gets one:
 * its own name, then its action model, then what most of its submenus mean.
 */
export function menuIconKey(node: SystemMenuNode): MenuIconKey {
  const own = matchIcon(fold(node.name)) ?? matchIcon(node.actionModel ?? '')
  if (own) return own
  const votes = new Map<MenuIconKey, number>()
  for (const child of node.children) {
    const key = menuIconKey(child)
    if (key !== 'list') votes.set(key, (votes.get(key) ?? 0) + 1)
  }
  const top = [...votes].sort((a, b) => b[1] - a[1])[0]
  return top ? top[0] : (matchIcon(firstActionable(node)?.actionModel ?? '') ?? 'list')
}

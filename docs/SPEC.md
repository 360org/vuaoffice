# SPEC.md — Đặc tả Kỹ thuật Chi tiết VuaOffice

> **Tài liệu Đặc tả Kỹ thuật (Technical Specification Document)**  
> **Tham chiếu từ**: [REQUIREMENTS.md](REQUIREMENTS.md) và [ARCH.md](ARCH.md)  
> **Phiên bản**: v0.6.7+

---

## 1. Cấu trúc Cây Thư mục & Workspace Monorepo

Dự án sử dụng mô hình npm workspaces với cấu trúc chuẩn hóa:

```text
vuaoffice/
├── 360/                    # 🌟 Hệ sinh thái Độc quyền 360 CORP (Zero Upstream Conflict)
│   ├── brand-config.json   # Cấu hình thương hiệu và tài nguyên đồ họa VuaOffice
│   ├── screenshots/        # Mô-đun Chụp màn hình & Biên tập Vector AI (AI Screenshots)
│   ├── tunnel/             # Lõi Egress Tunnel chống mass ban (Native WSS Proxy)
│   └── packages/
│       └── file-creator/   # Package @360/file-creator (Sinh file đa định dạng & Artifacts)
├── apps/
│   ├── docs/               # Ứng dụng Soạn thảo Văn bản (.docx)
│   ├── sheets/             # Ứng dụng Bảng tính & Phân tích Dữ liệu (.xlsx)
│   ├── slides/             # Ứng dụng Trình chiếu & Thiết kế Slide (.pptx)
│   ├── pdf/                # Ứng dụng Xem & Ghi chú PDF (.pdf)
│   ├── markdown/           # Ứng dụng Soạn thảo GFM Notes (.md)
│   ├── html/               # Ứng dụng Soạn thảo Web & Trang HTML (.html)
│   ├── mail/               # Ứng dụng Mail Client (Email & Lịch)
│   └── shell/              # Khung ứng dụng Desktop chính (Host Shell)
├── packages/
│   ├── docx-engine/        # Lõi phân tích và bố cục OpenXML DOCX
│   ├── pptx-engine/        # Lõi phân tích cấu trúc OpenXML PPTX
│   ├── pptx-render/        # Lõi render Slide Canvas & HarfBuzz Font Shaping
│   ├── file-parse/         # Lõi phân tích nhị phân và stream file
│   ├── ui/                 # Thư viện UI chung & Semantic CSS Tokens
│   ├── i18n/               # Hệ thống Đa ngôn ngữ (19 ngôn ngữ)
│   ├── font-metrics/       # Đo đạc kích thước font chính xác
│   ├── ai-provider/        # Tích hợp AI Gateway (VuaAI Pro, 9Router, Hermes)
│   ├── agent-core/         # Lõi thực thi Agentic Tools & Reasoning Loop
│   ├── ai-search/          # Tìm kiếm thông minh qua vector/embeddings
│   ├── project-store/      # Quản lý cấu trúc thư mục dự án cục bộ
│   └── electron-utils/     # Tiện ích IPC và tương tác hệ điều hành
├── docs/                   # Toàn bộ tài liệu kiến trúc, đặc tả, hướng dẫn
├── scripts/                # Kịch bản tự động hóa Whitelabel & Sync
└── tools/                  # Công cụ kiểm tra lint, theme colors, licenses
```

---

## 2. Đặc tả Cấu hình Whitelabel (`360/whitelabel/brand-config.json`)

```json
{
  "appName": "VuaOffice",
  "appId": "com.vuahethong.vuaoffice",
  "executableName": "vuaoffice",
  "author": "360 CORP",
  "defaultProvider": "vuaaipro",
  "vuaaiproUrl": "https://vuahethong.net",
  "ninerouterUrl": "https://api.9router.com/v1",
  "hermesUrl": "https://hermes.vuahethong.com/v1",
  "textReplacements": [
    {
      "files": [
        "apps/shell/src/renderer/src/strings.ts",
        "apps/shell/src/renderer/index.html",
        "apps/shell/src/renderer/update.html",
        "apps/shell/src/renderer/src/Home.tsx",
        "apps/shell/src/main/tab-manager.ts",
        "apps/shell/src/main/index.ts",
        "apps/docs/src/renderer/components/Ribbon.tsx",
        "apps/slides/src/renderer/components/RibbonHomeTab.tsx",
        "apps/slides/src/renderer/App.tsx",
        "apps/markdown/src/renderer/components/Ribbon.tsx",
        "apps/sheets/src/renderer/ExcelShell.tsx"
      ],
      "rules": [
        { "regex": "Genspark AI", "to": "VuaOffice AI" },
        { "regex": "\\bGenOffice\\b", "to": "VuaOffice" },
        { "regex": "\\bGenspark\\b", "to": "360 CORP" }
      ]
    }
  ]
}
```

---

## 3. Đặc tả Kỹ thuật các Module Ứng dụng Cốt lõi

### 3.1 VuaOffice Docs (`apps/docs`)
- **Định dạng**: `.docx` (OpenXML), `.doc` (via converter), `.txt`, `.rtf`.
- **Cơ chế Layout**: Phân trang theo thời gian thực (Real-time Canvas Pagination Engine).
- **Khả năng AI**: Paragraph-level AI Patching (chỉnh sửa cục bộ từng đoạn mà không làm xáo trộn bố cục và định dạng của các đoạn xung quanh).

### 3.2 VuaOffice Sheets (`apps/sheets`)
- **Định dạng**: `.xlsx`, `.xlsm`, `.csv`, `.tsv`.
- **Cơ chế Tính toán**: Nhân tính toán hiệu năng cao kết hợp Rust sidecar engine cho các tệp dữ liệu lớn (> 100,000 dòng).
- **Khả năng AI**: Tạo công thức Excel tự động, phân tích xu hướng dữ liệu, tự động tạo Pivot Table và biểu đồ trực quan hóa.

### 3.3 VuaOffice Slides (`apps/slides`)
- **Định dạng**: `.pptx`, `.ppsx`.
- **Cơ chế Render**: Canvas 2D + Konva Engine với HarfBuzz Text Shaping đảm bảo hiển thị chuẩn xác tiếng Việt và các ngôn ngữ phức tạp.
- **Khả năng AI**: Sinh dàn ý thuyết trình từ tài liệu Word/PDF, tự động tạo slide với bố cục và hình ảnh minh họa phù hợp.

### 3.4 VuaOffice PDF (`apps/pdf`)
- **Định dạng**: `.pdf`.
- **Cơ chế Render**: PDF.js WebWorker Rendering Engine với lớp phủ Vector Overlay phục vụ vẽ tay, đóng dấu, highlight và gạch chân.
- **Khả năng AI**: Đọc hiểu tài liệu dài (Long-Context PDF Q&A), tóm tắt các điểm chính và trích xuất bảng dữ liệu từ PDF sang Sheets.

### 3.5 VuaOffice Markdown (`apps/markdown`)
- **Định dạng**: `.md`, `.markdown`.
- **Cơ chế Soạn thảo**: Tiptap Editor (ProseMirror core) hỗ trợ GFM, KaTeX, Mermaid diagrams, và Task Lists.

### 3.6 VuaOffice Mail (`apps/mail`)
- **Giao diện**: Fluent UI Ribbon 3 cột theo chuẩn Microsoft Outlook.
- **Cơ sở dữ liệu**: SQLite cục bộ lưu trữ metadata, full-text search index và hàng đợi offline OpQueue.
- **Khả năng AI**: Tóm tắt chuỗi email dài, tạo bản thảo phản hồi thông minh và phân loại email quan trọng (Focused Inbox).

#### 3.6.1 Đối chiếu Đợt 1 với Outlook for Mac 15.26 (REA Wave 1 — Đã hoàn thành 2026-12-07)
Nguồn bằng chứng (chỉ đọc metadata qua REA, KHÔNG sao chép mã): `Outlook.sdef`, `en.lproj/ZStrings.strings`, danh sách `*.nib`. Toàn bộ các mục Đợt 1 (Outbox & gửi lại, Lightbox & lưu đính kèm thật, Cờ 3 trạng thái, 6 Danh mục màu, Tìm kiếm toán tử, Hội thoại Inbox+Sent, Độ ưu tiên, Yêu cầu xác nhận đã đọc khi gửi, Auto-Reply, Quy tắc thư, Hẹn giờ gửi, Hoàn tác gửi, Chặn người gửi, CRUD thư mục cục bộ, Snooze, Quick Steps, List-Unsubscribe, `@mention`, Xem nguồn thư, Chặn ảnh ngoài, Mở `.eml`) **đã hoàn thành** và được bảo vệ tự động trong `tools/check-360-features.mjs`.

#### 3.6.2 Đặc tả Khoảng trống Tính năng Đợt 2 — Quét Sâu 8 Phân hệ Outlook 15.26 (REA Deep Audit, 2026-12-07)
Bổ sung bằng chứng REA từ `Contents/Info.plist`, `Contents/Resources/Infobars.plist` (171 mẫu Infobar), `Contents/Resources/en.lproj/ZStrings.strings` (3.234 khoá), `OlkUIKit.framework` (`Localizable.strings` 2.471 khoá + `ZStrings.strings` 2.125 khoá), `OutlookCore.framework` (`ZStrings.strings` 1.064 khoá) và 80 native frameworks, đối chiếu trực tiếp với mã nguồn `apps/mail/src` và `packages/mail-engine/src`:

1. **Nhóm A — Giao thức IMAP/SMTP Hai Chiều & Lưu Trữ Thực (P0–P1)**:
   - **A1 (P0)**: Đồng bộ thao tác ngược lên máy chủ IMAP (`UID STORE` cờ `\Seen`/`\Flagged`/`\Answered`, `UID MOVE`/`UID COPY`, `EXPUNGE`, và `APPEND` thư đã gửi/nháp vào thư mục `Sent`/`Drafts` trên server). Hiện `NativeImapClient` mới đọc 1 chiều và `flushPendingOps` mới đẩy `send_draft`.
   - **A2 (P0)**: Đồng bộ cây thư mục IMAP thật (`LIST`/`LSUB`/`CREATE`/`RENAME`/`DELETE`/`SUBSCRIBE` + ánh xạ `SPECIAL-USE` RFC 6154) và tải thư trên mọi thư mục thay vì chỉ lấy 25 thư đầu của `INBOX`.
   - **A3 (P1)**: IMAP `IDLE` (RFC 2177) nhận thư đẩy tức thì + phân trang tải thêm thư cũ (`Load older messages` theo dải UID) & tải thân thư/đính kèm lớn theo yêu cầu (`Infobar [10, 241]`).
   - **A4 (P1)**: Nâng cấp `SQLiteMailStorage` từ tệp đơn `mail-local-store.json` sang SQLite thực + chỉ mục FTS5, tách blob đính kèm ra đĩa và bổ sung công cụ nén/sửa chữa DB (`repair`, `empty cache`).
   - **A5 (P1)**: Chế độ Ngoại tuyến chủ động (`Work Offline` / `Go Online`) & hiển thị hạn mức dung lượng hộp thư (`IMAP GETQUOTAROOT` / kích thước thư mục).
2. **Nhóm B — Khung Đọc Thư, Hệ Thống Infobars & Liên Thông VuaOffice Suite (P1–P3)**:
   - **B1 (P1)**: Thẻ lời mời họp `.ics` tương tác ngay trong `ReadingPane` (`Accept` / `Tentative` / `Decline` / `Propose New Time`, kiểm tra xung đột lịch `Infobar [200]` và gửi phản hồi iMIP `METHOD:REPLY`).
   - **B2 (P1)**: Mở trực tiếp tệp đính kèm `.docx`/`.xlsx`/`.pptx`/`.pdf`/`.md` sang tab tương ứng của **VuaOffice Suite**, nút **Lưu tất cả đính kèm (`Save All` / `.zip`)**, kéo-thả tệp ra Finder và gỡ đính kèm khỏi thư đã nhận (`Infobar [0]`).
   - **B3 (P1)**: Trả lời lồng ngay trong khung đọc (`Inline / Nested Compose` — `outlook/nestedCompose`) không cần mở hộp thoại đè lên chuỗi thư.
   - **B4 (P1)**: Infobar lịch sử tương tác (`Bạn đã trả lời / chuyển tiếp thư này vào lúc... [Xem thư]` — `Infobars [1..5]`) & hộp thoại phản hồi biên nhận đã đọc MDN (`message/disposition-notification`) khi người gửi yêu cầu.
   - **B5 (P2)**: Tìm kiếm trong nội dung thư đang mở (`Cmd+F` — `WebViewSearchPanel.nib`), thu phóng cỡ chữ đọc thư (`Zoom %`), dịch nhanh & đọc thành tiếng (`Read Aloud`).
   - **B6 (P2)**: Phân tích `Authentication-Results` (SPF/DKIM/DMARC) cảnh báo giả mạo/lừa đảo (Anti-Phishing) & hiển thị nhãn độ nhạy cảm (`Sensitivity: Personal / Private / Confidential` — `Infobars [2000..2002]`).
   - **B7 (P3)**: Xác thực chữ ký số & giải mã S/MIME (`multipart/signed`, `application/pkcs7-mime` — `Infobars [20..44]`).
3. **Nhóm C — Soạn Thảo, Định Địa Chỉ & Kiểm Soát Gửi Đi (P1–P2)**:
   - **C1 (P1)**: Tự động lưu nháp định kỳ vào thư mục `Drafts` (`Auto-save Drafts` theo `draftId`, khôi phục khi mở lại hoặc sự cố tắt ngang).
   - **C2 (P1)**: Tuỳ chọn dán thông minh (`Keep Source` / `Match Destination` / `Plain Text` — `RoosterEditor/pasteOption`), tự nén/đổi cỡ ảnh chèn inline và kiểm tra tổng dung lượng đính kèm vượt ngưỡng SMTP (`Infobar [1100]`).
   - **C3 (P2)**: Kéo-thả chip người nhận giữa `To`/`Cc`/`Bcc`, đặt `Reply-To` riêng, chọn địa chỉ gửi phụ (`Alias / Send As`) và chuyển tiếp nguyên gốc (`Redirect / Resend` — `Resent-From`).
   - **C4 (P2)**: Dải `MailTips` trước khi gửi (cảnh báo người nhận ngoài tên miền công ty, nhóm đông người nhận, trả lời tất cả khi mình ở `Bcc` — `outlook/mailtips`).
   - **C5 (P2)**: Gợi ý hoàn thành câu AI khi gõ (`Ghost Text Prediction` nhấn `Tab` — `RoosterEditor/TextPrediction`), bảng gõ tắt `AutoCorrect` & kiểm tra trợ năng/Alt-text ảnh (`Infobar [2004]`).
   - **C6 (P2)**: Gắn header `Sensitivity` (`Normal`/`Personal`/`Private`/`Confidential`) và yêu cầu biên nhận chuyển phát SMTP (`Delivery Receipt / DSN`).
4. **Nhóm D — Quản Trị Danh Sách, Xử Lý Hàng Loạt & Tổ Chức Thông Minh (P1–P2)**:
   - **D1 (P1)**: Chọn nhiều thư (`Checkbox`, `Shift+Click`, `Cmd/Ctrl+A`) + thanh thao tác hàng loạt (Xoá, Lưu trữ, Đánh dấu đã đọc, Di chuyển, Gắn nhãn/Cờ) kèm tiến trình (`BatchOperationProgressPane`).
   - **D2 (P1)**: Sắp xếp đa tiêu chí (`Arrange By`: Ngày, Người gửi, Tiêu đề, Dung lượng, Cờ, Danh mục, Đính kèm, Chưa đọc) & gom nhóm theo mốc thời gian (`Hôm nay`, `Hôm qua`, `Tuần này`, `Tháng trước`, `Cũ hơn`).
   - **D3 (P1)**: Chuyển đổi bố cục khung đọc (`Bên phải` / `Bên dưới` / `Tắt`), ghim/bỏ ghim **Thư mục Yêu thích (`Favorites`)** từ menu chuột phải và kéo-thả thư vào thư mục trên cây.
   - **D4 (P2)**: **Thư mục Tìm kiếm Thông minh (`Smart Folders / Saved Searches`)** trên thanh bên + hộp thoại dựng điều kiện tìm kiếm trực quan nhiều dòng (`AdvancedSearchView`).
   - **D5 (P2)**: Bộ công cụ dọn hộp thư: `Ignore / Mute Conversation` (tự chuyển mọi thư trả lời sau này vào Thùng rác), `Clean Up Thread` (lược bỏ thư con đã nằm trọn trong trích dẫn) & `Sweep` theo người gửi.
   - **D6 (P2)**: Cờ theo dõi gắn `Ngày bắt đầu`, `Hạn chót` & `Nhắc chuông` (`Infobars [60..77, 500..502]`) + quản lý CRUD Danh mục màu tuỳ chỉnh (`CreateCategory.nib`).
5. **Nhóm E — Lịch Biểu & Điều Phối Họp Chuẩn Doanh Nghiệp (P1–P2)**:
   - **E1 (P1)**: Luồng họp qua email chuẩn iTIP/iMIP (`METHOD:REQUEST`/`REPLY`/`CANCEL`): gửi thư mời họp cho người tham dự Bắt buộc/Tuỳ chọn, cập nhật/huỷ buổi họp và thống kê trạng thái RSVP từng người.
   - **E2 (P1)**: Lịch lặp lại chuẩn RFC 5545 `RRULE` (sửa 1 buổi lẻ vs sửa cả chuỗi — `Infobars [115, 124, 134]`) & cửa sổ nhắc việc/lịch nổi có `Snooze`/`Dismiss` (`ReminderWindow.nib`).
   - **E3 (P2)**: Đồng bộ Lịch 2 chiều (`CalDAV` / Google Calendar API / Microsoft Graph), hiển thị múi giờ kép (`Dual Timezone`) và khung kiểm tra rảnh/bận (`Scheduling Assistant`).
6. **Nhóm F — Danh Bạ & Sơ Đồ Tổ Chức (P1–P2)**:
   - **F1 (P1)**: **Nhóm liên hệ / Danh sách phân phối (`Contact Groups / Distribution Lists`)** — tạo nhóm phòng ban và bung tự động khi nhập trong `To`/`Cc`/`Bcc`.
   - **F2 (P1)**: Nhập/xuất danh bạ `.vcf` (vCard) & `.csv`, phát hiện & gộp liên hệ trùng lặp (`Duplicate Merge`), cùng thẻ lịch sử trao đổi (mọi email & lịch họp chung với liên hệ đó).
   - **F3 (P2)**: Đồng bộ danh bạ 2 chiều (`CardDAV` / Google / Microsoft) & tra cứu danh bạ nội bộ doanh nghiệp (`LDAP` + đồng bộ `res.partner` từ **VuaHeThong Pro / Odoo**).
7. **Nhóm G — Phân Hệ Ghi Chú (`Notes`) & Mở Rộng Công Việc (`To-Do`) (P2)**:
   - **G1 (P2)**: Bổ sung phân hệ **Ghi chú (`Notes`)** lên `AppRail` (`NoteListView` + `NoteEditorView`, gắn màu, ghim, tìm kiếm, chuyển nhanh email thành ghi chú).
   - **G2 (P2)**: Công việc lặp lại (`Task Recurrence`), việc con (`Subtasks`), mức ưu tiên/nhãn màu cho `To-Do` và kéo-thả email trực tiếp vào biểu tượng `To-Do` / `Calendar` trên `AppRail`.
8. **Nhóm H — Di Chuyển Dữ Liệu, Tích Hợp Hệ Điều Hành & Tự Động Cấu Hình (P1–P2)**:
   - **H1 (P1)**: Parser & Exporter thật cho hộp thư `.mbox`, `.pst`, `.olm` và tệp mẫu `.emltpl` trong `packages/mail-engine` (thay cho stub `PstContainerReader` hiện tại).
   - **H2 (P1)**: Đăng ký URI scheme `mailto:` (ứng dụng Mail mặc định của OS), liên kết tệp `.ics`/`.vcf` và cập nhật huy hiệu số thư chưa đọc (`Badge Count`) trên biểu tượng Dock/Taskbar & tab VuaOffice.
   - **H3 (P2)**: Tự động dò cấu hình máy chủ IMAP/SMTP cho tên miền riêng (`Autodiscover / Autoconfig` DNS SRV & ISPDB) + chế độ **Hồ sơ Tập trung (`Focus Profiles`)** lọc tài khoản theo ca làm việc.

---

## 4. Đặc tả Tích hợp AI Provider & Gateway (`@genoffice/ai-provider`)

### 4.1 Định nghĩa Types & Providers
```typescript
export type AiProviderId = 
  | 'vuaaipro' 
  | 'ninerouter' 
  | 'hermes' 
  | 'genspark' 
  | 'anthropic' 
  | 'openai' 
  | 'gemini' 
  | 'deepseek' 
  | 'custom'
```

### 4.2 Cấu hình Provider Metadata
```typescript
export const AI_PROVIDERS: readonly AiProviderMeta[] = [
  {
    id: 'vuaaipro',
    label: 'VuaAI Pro AI (360 CORP)',
    models: ['claude-3-5-sonnet', 'gpt-4o', 'gemini-1.5-pro', 'deepseek-chat'],
    defaultModel: 'claude-3-5-sonnet',
    keyPlaceholder: 'sk-or-...',
    needsBaseUrl: true,
  },
  {
    id: 'ninerouter',
    label: '9Router AI (360 CORP)',
    models: ['claude-3-5-sonnet', 'gpt-4o', 'gemini-1.5-pro', 'deepseek-chat'],
    defaultModel: 'claude-3-5-sonnet',
    keyPlaceholder: 'sk-9r-...',
    needsBaseUrl: true,
  },
  {
    id: 'hermes',
    label: 'Hermes Agent (360 CORP)',
    models: ['hermes-3-llama-3.1-8b', 'hermes-3-llama-3.1-70b', 'custom-hermes-model'],
    defaultModel: 'hermes-3-llama-3.1-8b',
    keyPlaceholder: 'sk-hermes-...',
    needsBaseUrl: true,
  },
  // ...
]
```

---

## 5. Đặc tả Cơ chế Tự động Cập nhật & Kiểm tra Thủ công (Auto & Manual Updater)

- **Cấu hình Feed URL**: Tự động trỏ về `https://github.com/360org/vuaoffice/releases/latest/download`.
- **Cơ chế Kiểm tra Định kỳ (Background Check)**: Tự động chạy sau 15 giây khi khởi động và lặp lại mỗi 4 giờ. Giữ im lặng nếu không có bản cập nhật mới hoặc lỗi mạng.
- **Cơ chế Kiểm tra Thủ công (Manual Check)**: Gọi qua hàm `checkForUpdatesManual()` khi người dùng chọn menu:
  - Hiển thị Dialog thông báo nếu đang ở bản mới nhất hoặc lỗi kết nối.
  - Mở cửa sổ Update UI nếu có bản phát hành mới với tùy chọn: *Download*, *Install & Restart*, *Later*.

---

## 6. Đặc tả Tính năng Thu thập Log & Báo cáo Lỗi (Diagnostic Report System)

Hệ thống cung cấp cơ chế thu thập và báo cáo lỗi trực tiếp về bộ phận kỹ thuật 360 CORP qua GitLab Issues:

- **Đường dẫn Menu**: `Help` ➜ `Troubleshooting` ➜ `Generate Log, Diagnostic Report…` (hoặc `Tạo Báo cáo Chẩn đoán & Log lỗi…`).
- **Giao diện Modal (`DiagnosticReportModal.tsx`)**:
  - **Mã định danh sự cố (Reference ID)**: Dạng `VUA-DIAG-YYYYMMDD-XXXXX` kèm nút copy nhanh.
  - **Thông tin hệ thống**: OS Platform/Arch, Electron, Chromium, Node.js version, RAM metric, Developer Mode state, Language & Theme.
  - **Kiểm tra mạng song song (Network Reachability)**: Ping đồng thời GitLab API, VuaAI Pro AI, 9Router AI và Hermes Agent endpoint với timeout 4s.
  - **Bộ lọc bảo mật (Scrubber & Redactor)**:
    - Xóa sạch đường dẫn thư mục cá nhân (`/Users/...` ➜ `~`).
    - Redact toàn bộ Bearer Token, API Key (`sk-...`, `glpat-...`, `ghp_...`).
    - Làm mờ địa chỉ email và địa chỉ IPv4 cục bộ.
    - Ẩn cấu hình nhạy cảm (`<redacted>`).
  - **Xuất tệp (Export to file)**: Hỗ trợ lưu ra `.txt` hoặc `.json` qua hộp thoại Save Dialog của hệ điều hành.
  - **Gửi về VuaOffice (Send to VuaOffice)**: Định dạng báo cáo dạng Markdown hoàn chỉnh và gửi trực tiếp về GitLab Issues của `360org/vuaoffice`.

---

## 7. Đặc tả Giao thức Xác thực 360 CORP Odoo Auth Provider & Deep Link SSO

### 7.1 Luồng Xác thực 1-Click SSO Web-to-App

1. **Khởi chạy từ Desktop**:
   - Khi người dùng bấm **"Đăng nhập bằng 360 CORP"** trên màn hình Home Launcher, Electron kích hoạt `shell.openExternal(odooAuthUrl)`.
   - `odooAuthUrl`: `https://vuahethong.net/vuaoffice/auth?redirect_uri=vuaoffice://auth/callback&state=<NONCE>`

2. **Xác thực / Đăng ký trên Odoo Portal (`backend_base` / `vuaoffice_auth`)**:
   - Giao diện Odoo Auth Portal yêu cầu người dùng cung cấp tối thiểu 3 trường thông tin:
     - **Họ & Tên (`name`)**
     - **Email (`email` / `login`)**
     - **Số điện thoại (`phone` / `mobile`)**
   - Nếu tài khoản đã tồn tại: Tiến hành đăng nhập.
   - Nếu chưa có tài khoản: Tự động đăng ký người dùng mới trong hệ thống Odoo.
   - Khi xác thực thành công, Odoo redirect về:
     `vuaoffice://auth/callback?token=<JWT_OR_API_TOKEN>&name=<NAME>&email=<EMAIL>&phone=<PHONE>&state=<NONCE>`

3. **Xử lý Deep Link tại Tiến trình Electron Shell (`apps/shell/src/main/index.ts`)**:
   - Đăng ký scheme: `app.setAsDefaultProtocolClient('vuaoffice')`.
   - Bắt sự kiện:
     - macOS: `app.on('open-url', (event, url) => handleDeepLinkAuth(url))`
     - Windows/Linux: `app.on('second-instance', (event, argv) => handleDeepLinkAuth(extractDeepLinkUrl(argv)))`
   - Phân tích URL và lưu trữ:
     - Trích xuất `token`, `name`, `email`, `phone`.
     - Lưu thông tin an toàn vào `~/.genoffice/auth.json` (mode `0o600`).
     - Phát event IPC `HOME_CHANNELS.accountLoginEvent` với payload `{ phase: 'success', name, email, phone }`.

4. **Trạng thái Giao diện Renderer (`Home.tsx`)**:
   - Cập nhật tức thì trạng thái Đã Đăng Nhập kèm Tên & Email người dùng.
   - Không thực hiện polling, không gây pending hay treo ứng dụng.

---

**Chủ quản**: 360 CORP  
**Trạng thái**: Đã phê duyệt (Approved)  
**Ngày cập nhật**: 2026-08-25


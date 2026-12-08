# ROADMAP.md — Lộ trình Phát triển VuaOffice & VuaMail Suite

> Tài liệu định hướng lộ trình phát triển tính năng cho bộ sản phẩm VuaOffice & VuaMail.

---

## 🎯 Tổng quan Mục tiêu (Milestones)

```mermaid
gantt
    title Lộ trình Phát triển VuaMail & VuaOffice
    dateFormat  YYYY-MM-DD
    section Phase 1: Core Engine
    Khởi tạo VuaMail & SQLite WAL        :done,    p1_1, 2026-08-10, 2026-08-15
    Outlook Fluent UI 3 Cột (React 19)   :done,    p1_2, 2026-08-12, 2026-08-15
    Đồng bộ Icon & Whitelabel VuaOffice :done,    p1_3, 2026-08-14, 2026-08-15
    section Phase 2: AI & Mail Features
    AI Smart Summary & Compose Assistant :done,    p2_1, 2026-08-15, 2026-08-18
    Đính kèm file & Preview Docx/PDF     :done,    p2_2, 2026-08-16, 2026-08-22
    Quản lý Nhiều Tài khoản (Multi-acc)  :done,    p2_3, 2026-08-16, 2026-08-28
    section Phase 3: Sync & Protocol
    Kết nối IMAP / SMTP & OAuth2         :done,    p3_1, 2026-08-16, 2026-09-05
    OpQueue Sync Engine & Conflict Res   :done,    p3_2, 2026-08-16, 2026-09-10
    section Phase 4: Contacts & Calendar
    Tích hợp Danh bạ (People / Contacts) :done,    p4_1, 2026-08-16, 2026-09-20
    Lịch biểu & Nhắc việc (Calendar/Todo):done,    p4_2, 2026-08-16, 2026-09-30
    section Phase 5: Release & Packaging
    Zero-Conflict Merge vào vuaoffice    :active,  p5_1, 2026-08-15, 2026-10-01
    Đóng gói Installer macOS/Win/Linux   :done,    p5_2, 2026-08-16, 2026-10-10
```

---

## 📌 Chi tiết các Giai đoạn Phát triển

### Giai đoạn 1: Core Engine & Fluent UI (Đã hoàn thành - v0.6.6)
- [x] Khởi tạo module `apps/mail` (@genoffice/mail) độc lập trong monorepo.
- [x] Xây dựng Database SQLite WAL mode (`vuamail-local.db`) với các bảng `accounts`, `email_folders`, `emails`, `email_bodies`, `op_queue`.
- [x] Port giao diện từ VuaMailUI (Blazorise Outlook) sang React 19 Fluent UI:
  - AppRail (thanh icon ứng dụng dọc).
  - FolderTree (Favorites & Hộp thư cá nhân).
  - MailList (tab Focused / Other, tìm kiếm thư, unread badge).
  - ReadingPane (nội dung thư HTML/Text, avatar, header chi tiết).
  - ComposeModal (soạn thư mới).
- [x] Tích hợp bộ icon và thương hiệu chính thức VuaOffice (`icon.png`, `icon.icns`, `icon.ico`).

### Giai đoạn 2: Trợ lý AI & Trải nghiệm Hộp thư (Đã hoàn thành - v0.7.0)
- [x] Tích hợp AI Smart Summary (tóm tắt chuỗi email 3 ý chính).
- [x] Tích hợp AI Draft Assist (soạn thảo và trau chuốt email tự động).
- [x] Xem trước tệp đính kèm tài liệu Office (DOCX, XLSX, PPTX, PDF) trực tiếp bằng engine VuaOffice.
- [x] Quản lý đa tài khoản email và chuyển đổi hộp thư nhanh qua ProfileView & FolderTree.
- [x] Bộ lọc nâng cao: Lọc theo cờ (flagged), tệp đính kèm (has attachments), ngày gửi và trạng thái chưa đọc.

### Giai đoạn 3: Giao thức Mail & Xác thực Chuẩn Microsoft Outlook (Đã hoàn thành - v0.8.0)
- [x] Triển khai luồng xác thực và lựa chọn nhà cung cấp dịch vụ chuẩn 100% Microsoft Outlook:
  - **Bước 1 (Input Email & Heuristic Auto-Discovery)**: Tự động phân giải domain (@gmail.com -> Google Workspace, @outlook.com/@hotmail.com -> Microsoft 365, @360.org.vn/@vuahethong.com -> 360 CORP SSO, @icloud.com -> Apple iCloud, @yahoo.com -> Yahoo Mail).
  - **Bước 2 (Provider Grid Selection)**: Lưới 8 nhà cung cấp dịch vụ chuẩn Outlook (Microsoft 365, Outlook.com, Exchange, Google Workspace, iCloud, Yahoo, 360 CORP SSO, IMAP / POP3) khi gặp domain tuỳ chỉnh hoặc người dùng chọn nâng cao.
  - **Bước 3 (Manual IMAP / POP & SMTP Configuration)**: Form cấu hình thông số Server Host, Port, SSL/TLS và chứng thực bảo mật cho doanh nghiệp tự host mail server.
- [x] Khắc phục triệt để lỗi Google OAuth "Couldn't sign you in - This browser or app may not be secure":
  - Triệt tiêu toàn bộ Chromium Client Hints (`sec-ch-ua`, `sec-ch-ua-mobile`, `sec-ch-ua-platform`, `sec-ch-ua-model`) trong `webRequest.onBeforeSendHeaders`.
  - Giả lập User-Agent Safari Desktop macOS chuẩn (`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15`).
- [x] Khắc phục triệt để lỗi cửa sổ đăng nhập Microsoft Identity tự đóng sớm:
  - Cô lập điều hướng URL trong `will-redirect`, `will-navigate`, `did-navigate`.
  - Loại trừ các URL chuyển hướng trung gian của Microsoft (`prefetch.aspx`, `reprocess`, `login.live.com`). Cửa sổ chỉ đóng khi nhận được Authorization Code (`code=`) hoặc đã vào sâu trong hộp thư (`/mail/0`, `/mail/inbox`).
- [x] Hỗ trợ kết nối IMAP / SMTP socket trực tiếp (`NativeImapClient`, `NativeSmtpClient`) với mã hoá TLS/SSL.
- [x] Cơ chế đồng bộ 2 chiều ngầm (Background Sync Orchestrator).
- [x] Thực thi hàng đợi ngoại tuyến OpQueue (tự động flush các tác vụ đánh dấu đọc, gắn cờ, gửi thư khi có mạng).
- [x] Xử lý giải quyết xung đột dữ liệu (Conflict Resolution & Optimistic UI).

### Giai đoạn 4: Danh bạ & Lịch biểu (Đã hoàn thành — v1.0.x)
- [x] Tích hợp Danh bạ `PeopleView.tsx` (đồng bộ danh bạ thật theo tài khoản + gợi ý chip người nhận To/Cc/Bcc).
- [x] Tích hợp Lịch biểu `CalendarView.tsx` (dữ liệu SQLite bền vững + parser/generator `.ics` RFC 5545 + đồng bộ link iCal `.ics` + gửi lời mời họp).
- [x] Quản lý công việc `TodoView.tsx` (dữ liệu SQLite bền vững + đồng bộ 2 chiều thư gắn cờ + liên kết ngược `sourceEmailId`).

### Giai đoạn 5: Phát hành & Đóng gói Phân phối (Đang thực hiện - v1.0.x)
- [x] Đóng gói bộ cài đặt local macOS Intel x64 (`VuaOffice.app`) thay thế trực tiếp vào `/Applications/VuaOffice.app`.
- [ ] Kiểm thử tự động E2E và tối ưu hiệu năng bộ nhớ.
- [ ] Quy trình tự động merge Zero-Conflict vào `vuaoffice/main`.
- [ ] Đóng gói bộ cài đặt Universal:
  - macOS (Apple Silicon DMG & Intel DMG).
  - Windows (x64 / x86 Setup EXE).
  - Linux (AppImage & DEB).

---

### Giai đoạn 6: Hoàn thiện Tính năng Thật & Outlook Parity 100% (Hoàn thành — 2026-12-07)

> Đã hoàn thành toàn bộ 4 Wave: xóa sạch 100% mockup tĩnh (`BrainView`, `TodoView`, `CalendarView`) và hoàn thành 15/15 hạng mục Outlook Parity P1/P2/P3 cùng 6 hạng mục trọng yếu theo yêu cầu Sếp (Privacy Banner chặn ảnh ngoài, OAuth trình duyệt hệ thống, Hệ thống chữ ký chuyên nghiệp, Bộ gõ Rich Text đầy đủ, Hội thoại đa thư mục Inbox+Sent, Mở file `.eml` từ Finder).

#### Wave 1 — Nền tảng Lưu trữ Bền vững, IPC & Sync Orchestrator (Hoàn thành)
- [x] **Storage & IPC mở rộng** (`sqlite-storage.ts`, `async-storage.ts`, `mail-intelligence.ts`, `ipc-events.ts`, `mail-ipc.ts`, `preload/index.ts`, `shared/types.ts`):
  - [x] `brainProfiles`: Lưu & phân tích hồ sơ Email Brain từ thư thật theo từng tài khoản (số thư, đối tác, chủ đề, nhịp làm việc, ngôn ngữ, facts CRUD).
  - [x] `todos`: Lưu bền vững danh sách công việc + tự động đồng bộ thư gắn cờ (`flagStatus === 'flagged'`) + liên kết ngược `sourceEmailId`.
  - [x] `calendarEvents` & `calendarFeeds`: Lưu bền vững sự kiện lịch + parser `.ics` (RFC 5545 `VEVENT`) trích lời mời họp từ email + đồng bộ link iCal `.ics` + sinh lời mời `.ics`.
  - [x] **Folder CRUD & Bulk Folder Actions**: Tạo / đổi tên / xoá thư mục tuỳ chỉnh, Đánh dấu tất cả đã đọc (`markAllRead`), Dọn thùng rác/Thư rác (`emptyFolder`).
  - [x] **Settings / Blocked Senders / Mail Rules / Quick Steps**: Lưu bền vững thay vì `useState` tạm; tự thực thi Blocked Senders (`email`, `@domain`, `*@domain`) & Rules khi nhận thư mới + chạy thủ công.
  - [x] **Scheduled Send / Undo Send / Snooze**: Gửi hẹn giờ (`scheduledAtIso`), huỷ gửi hoàn tác trước khi đẩy SMTP, tạm hoãn thư (`snoozedUntilIso`) và tự đánh thức khi đến hạn.
  - [x] **Native Desktop Notifications**: Thông báo macOS/Windows native (`Notification`) khi có thư mới hoặc đến hạn nhắc Snooze/Lịch.
  - [x] **Message Source, `List-Unsubscribe`, Cross-Folder Thread & `.eml` File Opener**: Trích xuất & lưu `rawHeaders` + `listUnsubscribe` trong `packages/mail-engine/src/eml/parser.ts`; IPC `getThreadEmails` gom Inbox+Sent; `registerEphemeralEml` + liên kết file `.eml` macOS/Windows (`electron-builder.cjs` + `apps/shell/src/main/index.ts`).

#### Wave 2 — Thay thế 100% 3 Tab Mockup thành Tính năng Thật (Hoàn thành)
- [x] **Email Brain (`BrainView.tsx`)**: Xoá sạch `DEMO_FACTS` & số đếm giả; phân tích thật từ hộp thư của tài khoản đang chọn + làm giàu bằng VuaAI Pro + thêm/sửa/xoá facts + cập nhật thời gian thật.
- [x] **To-Do (`TodoView.tsx`)**: Xoá `INITIAL_TASKS`; nối storage bền vững + đồng bộ 2 chiều với thư gắn cờ + nối `onCreateTask` từ `ReadingPane`/`AiPanel` (mở lại thư gốc 1 click).
- [x] **Calendar (`CalendarView.tsx`)**: Xoá `DEMO_EVENTS` (năm 2026 cố định), `window.prompt()`/`alert()`; dùng ngày hôm nay thật, lưới lịch đúng thứ, modal tạo/sửa sự kiện thật, nhập/đăng ký iCal `.ics`, gửi lời mời họp `.ics`, nối `onCreateCalendar` từ `ReadingPane`/`AiPanel`.

#### Wave 3 — Hoàn thiện Outlook Parity P1 / P2 / P3 trên UI Mail (Hoàn thành)
- [x] **[P1] Luồng đăng nhập OAuth trình duyệt hệ thống chuẩn Outlook (`OAuthWaitingModal.tsx`)**: Màn hình chờ OAuth rõ ràng (logo Google/Microsoft, thông báo *"Trình duyệt đã được mở. Vui lòng đăng nhập vào `<email>` và quay lại sau khi hoàn tất"*, nút **Mở lại trình duyệt để đăng nhập** giữ nguyên phiên loopback qua `reopenActiveAuthUrl()` + nút **Huỷ**).
- [x] **[P1] Bộ gõ soạn thư Rich Text chuẩn Microsoft Outlook (`ComposeModal.tsx`, `compose-helpers.ts`)**: Đầy đủ Font (Aptos/Calibri/Segoe UI/Arial/Georgia/Times/Mono), cỡ chữ + `A↑/A↓`, Kiểu tiêu đề (`P/H1/H2/H3`), Bảng màu chữ & màu tô sáng (Highlight Palette), `B/I/U/S`, **Chỉ số trên/dưới (`X²`/`X₂`)**, Danh sách dấu chấm/số, **Tăng/giảm thụt lề**, Căn lề, Giãn dòng, **Chọn lưới Bảng (Table Grid Picker)**, Đường kẻ ngang, **Chèn ảnh từ máy tính (base64 inline) hoặc URL**, Chèn/gỡ Link, Emoji, **Xoá định dạng (`Clear Formatting`)**, **Sao chép định dạng (`Format Painter`)**, Trích dẫn & Khối mã.
- [x] **[P1] Hệ thống Chữ ký Email Chuyên nghiệp chuẩn Microsoft Outlook (`SettingsModal.tsx`, `ComposeModal.tsx`, `compose-helpers.ts`)**: Lưu bền vững nhiều chữ ký Rich HTML (đậm/nghiêng/màu/link/chèn ảnh logo/mẫu thiết kế sẵn), gán chữ ký mặc định **theo từng tài khoản** tách riêng **Thư mới** và **Trả lời/Chuyển tiếp**, tự động chèn & **thay thế sạch** khối chữ ký phía trên phần trích dẫn (không nối chồng khi đổi chữ ký hoặc đổi tài khoản `Từ:`), kèm nút **Không dùng chữ ký** và **Quản lý chữ ký...**.
- [x] **[P1] Chặn ảnh ngoài bảo vệ quyền riêng tư (`EmailHtmlFrame.tsx`, `ReadingPane.tsx`)**: Chặn mặc định ảnh `http/https` & CSS `url(...)` (chống tracking pixel, vẫn giữ nguyên ảnh inline `cid:`/`data:` và iframe `sandbox="allow-same-origin"` không `allow-scripts`), hiện Privacy Banner kèm nút **Tải hình ảnh bên ngoài**, **Tin cậy người gửi** và **Đi tới Cài đặt**.
- [x] **[P1] Hội thoại đa thư mục Inbox + Sent & ReadingPane xếp tầng (`mail-search-thread.ts`, `MailList.tsx`, `ReadingPane.tsx`)**: Gom thư đến và thư đã gửi/trả lời thành 1 chuỗi hội thoại duy nhất kèm huy hiệu **Đã gửi**, nút mở rộng `▾`/`▸` và hiển thị xếp tầng chuỗi thư trong `ReadingPane`.
- [x] **[P1] Mở trực tiếp file `.eml` bằng VuaOffice Mail**: Khai báo `fileAssociations` `.eml` trong `apps/shell/electron-builder.cjs` + xử lý `open-file` / CLI argv trong `apps/shell/src/main/index.ts` + `openEmlFile` trong `apps/mail/src/main/mail-main.ts`.
- [x] **[P1] Hẹn giờ gửi (Scheduled Send)**: Chọn thời điểm gửi trong `ComposeModal`, hiện trạng thái hẹn giờ & nút huỷ/gửi ngay trong Outbox.
- [x] **[P1] Hoàn tác gửi (Undo Send 5–30s)**: Toast đếm ngược cấu hình thật theo `mailSettings.undoSendSeconds`; bấm Hoàn tác huỷ lệnh gửi và mở lại bản nháp.
- [x] **[P1] Chặn người gửi (Block Sender)**: Chặn 1 chạm từ menu ngữ cảnh/ReadingPane + quản lý danh sách chặn thật trong Settings/Profile + tự chuyển thư mới vào Thư rác.
- [x] **[P1] Quản lý thư mục (Folder CRUD)**: Tạo / đổi tên / xoá thư mục tuỳ chỉnh ngay trên `FolderTree`.
- [x] **[P1] Đánh dấu tất cả đã đọc & Dọn thùng rác/Thư rác**: Menu chuột phải và nút thao tác nhanh trên `FolderTree`.
- [x] **[P2] Quy tắc thư (Rules)**: Tạo/sửa/xoá/bật-tắt/chạy ngay quy tắc thật trong `SettingsModal` và tự chạy khi đồng bộ thư mới.
- [x] **[P2] Thông báo hệ thống khi có thư mới**: Bật/tắt & âm báo lưu bền vững, bắn thông báo hệ điều hành thật.
- [x] **[P2] Bộ phím tắt danh sách thư chuẩn**: `j`/`k`/Arrow, `Delete`/`Backspace`, `e` lưu trữ, `r`/`a`/`f`, `u` đọc/chưa đọc, `s` gắn cờ, `c` soạn thư, `/` tìm kiếm.
- [x] **[P2] Nhắc quên đính kèm (Attach Reminder)**: Cảnh báo nhẹ trong `ComposeModal` khi nội dung nhắc tới tệp đính kèm nhưng chưa gắn tệp nào (bỏ qua phần chữ ký/trích dẫn).
- [x] **[P2] Hộp thư đến hợp nhất nhiều tài khoản (Unified Inbox)**: Hiển thị badge tài khoản rõ ràng trên danh sách thư và lọc mượt trên `all_accounts`.
- [x] **[P3] Tạm hoãn thư (Snooze) & Nhắc việc**: Tạm hoãn thư theo mốc thời gian (cuối ngày/sáng mai/tuần sau/tuỳ chọn) và tự bật lại vào Hộp thư đến kèm thông báo.
- [x] **[P3] Hủy đăng ký 1 chạm (`List-Unsubscribe`)**: Thanh banner hủy đăng ký trong `ReadingPane` hỗ trợ chuẩn `mailto:` và `https://`.
- [x] **[P3] Bước nhanh (Quick Steps)**: Tạo & chạy chuỗi hành động 1 chạm từ `MailRibbon` / menu chuột phải `MailList`.
- [x] **[P3] `@mention` trong soạn thư + tìm `mentions:`**: Gợi ý liên hệ khi gõ `@` trong `ComposeModal`, tự thêm vào `To` và hỗ trợ lọc `mentions:` trong thanh tìm kiếm.
- [x] **[P3] Xem nguồn thư (View Source / Headers)**: Modal xem toàn bộ header gốc & mã nguồn EML trong `ReadingPane` và menu chuột phải.

#### Wave 4 — Kiểm thử Toàn diện, Đồng bộ Checklist, Gate & Đóng gói (Hoàn thành)
- [x] Bộ test tự động 28 case mới (`apps/mail/tests/mail-wave1-3-parity.test.tsx`), tổng 17 file test / 184 test pass 100%.
- [x] Cập nhật `docs/360_FEATURE_CHECKLIST.md` (chuyển toàn bộ mục hoàn thành từ §1.1 lên bảng chính) và bổ sung assertion vào `tools/check-360-features.mjs`.
- [x] Pass 100%: `typecheck`, `vitest`, `check-theme-colors`, `brand:gate`, rebuild `@genoffice/mail` + `@genoffice/shell`, đóng gói macOS x64 và cài `/Applications/VuaOffice.app` + `codesign --verify`.

---

### Giai đoạn 7: Đợt 2 — Đối Chiếu Toàn Diện 8 Phân Hệ Outlook 15.26 (35 Hạng Mục A1–H3)

> Tracking trực tiếp theo `docs/360_FEATURE_CHECKLIST.md` §1.2 (35 hạng mục chia 4 Batch theo ưu tiên P0 → P1 → P2/P3).

#### Tính năng Trọng yếu — Chuyển đổi Exchange → IMAP Không chạm (Zero-Touch) & Di chuyển Hộp thư Gốc (Hoàn thành — 2026-12-07)
- [x] **Bộ chuẩn hoá địa chỉ Exchange → RFC 5322 (`packages/mail-engine/src/address/exchange-sanitizer.ts`)**: Phân giải `EX:` / `X.500` / `LegacyExchangeDN` / `IMCEAEX-` từ Danh bạ, lịch sử thư & trích dẫn body; gỡ dấu nháy `'email' <email>`, tách dấu `;`, khử trùng lặp giữ tên hiển thị đầy đủ; chuẩn hoá header EML nguyên vẹn thân thư/đính kèm (`sanitizeRawEmlHeaders`) và tách tệp `.mbox` (`splitMboxToRawEmls`).
- [x] **Zero-Touch Reply / Reply All & SMTP Guard (`mail-search-thread.ts`, `RecipientChipsInput.tsx`, `mail-protocol-client.ts`, `mail-sync-orchestrator.ts`)**: Bấm Reply / Reply All trên thư cũ thời Exchange tự làm sạch người nhận và đẩy `RCPT TO:` SMTP thuần sang máy chủ IMAP/SMTP (Stalwart/Dovecot/...) mà không cần người dùng thao tác thủ công.
- [x] **Tự dọn SQLite + Auto-Complete khi đổi máy chủ (`sqlite-storage.ts`, `mail-ipc.ts`, `AccountConfigForm.tsx`)**: `UPDATE_ACCOUNT` phát hiện đổi `provider`/`imapHost`/`smtpHost`/`incomingProtocol` tự động chạy `sanitizeMailboxExchangeData` + `syncContactsFromEmails`, xoá sạch gợi ý `EX:` rác.
- [x] **Trình Di chuyển Hộp thư Exchange → IMAP Native (`exchange-imap-migrator.ts`, `ImportExportModal.tsx`, `SettingsModal.tsx`)**: Hỗ trợ 3 chế độ nguồn (Server Exchange/IMAP cũ, Hộp thư cục bộ VuaOffice, Tệp `.eml`/`.mbox`), ánh xạ thư mục đặc biệt (`Sent Items`→`Sent`, `Deleted Items`→`Trash`, `Junk Email`→`Junk`), batch `APPEND`, chống trùng `Message-ID`, thanh tiến trình realtime & nút Huỷ an toàn.

#### Batch 2.1 — Giao thức IMAP 2 Chiều, Thư mục Thật, IDLE/Phân trang, SQLite+FTS5, Cấu hình Tài khoản/Data File chuẩn Outlook, Auto-Save Draft & Sync Popup (Hoàn thành — 2026-12-07)
- [x] **A1 [P0]**: Đồng bộ IMAP 2 chiều lên máy chủ (`UID STORE` `\Seen`/`\Flagged`/`\Answered`, `UID MOVE`/`COPY`, `EXPUNGE`, `APPEND` Sent/Drafts).
- [x] **A2 [P0]**: Đồng bộ cây thư mục IMAP thật (`LIST`/`LSUB`/`CREATE`/`RENAME`/`DELETE`/`SUBSCRIBE`, RFC 6154 `SPECIAL-USE`, Modified UTF-7) & tải thư mọi thư mục.
- [x] **A3 [P1]**: IMAP `IDLE` Push Realtime & Phân trang tải thư cũ (`Load older messages`) + nút tải thêm trong `MailList`.
- [x] **A4 [P1]**: SQLite thực (`node:sqlite` WAL) + FTS5 Full-Text Search tiếng Việt + tách tệp đính kèm ra đĩa + Ánh xạ thư mục **Data Files** chuẩn Outlook (`migrate` / `attach` / `openDataFolder` / `reset` + fallback an toàn khi ổ ngoài ngắt kết nối) + Công cụ Nén/Sửa/Dọn cache (`Repair / Compact / Empty Cache`).
- [x] **A5 [P1]**: Chế độ Ngoại tuyến chủ động (`Work Offline` / `Go Online`), Hạn mức dung lượng (`IMAP QUOTA` / Folder Size), Hộp thoại chi tiết **Gửi/Nhận chuẩn Outlook (`SyncStatusModal`)** khi bấm góc dưới phải, nút Đồng bộ chuyển sang góc phải `MailRibbon`, và form Cấu hình Tài khoản chuẩn Outlook (`SSL/TLS`, `STARTTLS`, `None`, `allowSelfSignedCert`, xác thực SMTP riêng, IMAP root path, POP3 retention, kiểm tra kết nối trực tiếp).
- [x] **C1 [P1]**: Tự động lưu Thư nháp định kỳ & khi đóng (`Auto-save Drafts`), khôi phục phiên soạn dở từ `Drafts` và tự xoá bản nháp khi gửi thành công.

#### Batch 2.2 — Quản lý Danh sách, Khung đọc, Họp RSVP & Đính kèm Suite (D1–D3, B1–B4)
- [x] **D1 [P1]**: Chọn nhiều thư (`Checkbox`, `Shift+Click`, `Cmd/Ctrl+A`) & Thanh thao tác hàng loạt kèm tiến trình.
- [x] **D2 [P1]**: Sắp xếp đa tiêu chí (`Arrange By`) & Gom nhóm theo mốc ngày (`Hôm nay`, `Hôm qua`, `Tuần này`...).
- [x] **D3 [P1]**: Vị trí khung đọc (`Phải` / `Dưới` / `Tắt`), Ghim/Bỏ ghim `Thư mục Yêu thích` & Kéo-thả thư vào thư mục.
- [x] **B1 [P1]**: Thẻ lời mời họp `.ics` tương tác ngay trong `ReadingPane` (`Accept`/`Tentative`/`Decline`/`Propose New Time` + báo trùng lịch + `METHOD:REPLY`).
- [x] **B2 [P1]**: Mở trực tiếp đính kèm `.docx/.xlsx/.pptx/.pdf/.md` trong Tab VuaOffice + `Save All (ZIP)` + Kéo-thả ra Finder + Gỡ đính kèm.
- [x] **B3 [P1]**: Trả lời lồng trực tiếp trong `ReadingPane` (`Inline / Nested Reply`).
- [x] **B4 [P1]**: Infobar lịch sử phản hồi (`Bạn đã trả lời/chuyển tiếp lúc...`) & Gửi biên nhận đã đọc MDN khi nhận yêu cầu.

#### Batch 2.3 — Soạn thảo nâng cao, Lịch iTIP/RRULE, Danh bạ Nhóm/vCard & Di chuyển Dữ liệu/OS (C2, E1–E2, F1–F2, H1–H2)
- [x] **C1 [P1]**: Tự động lưu Thư nháp định kỳ (`Auto-save Drafts`) & Khôi phục phiên soạn dở từ `Drafts` *(đã hoàn thành cùng Batch 2.1)*.
- [x] **C2 [P1]**: Dán thông minh (`Giữ gốc / Khớp đích / Thuần văn bản`), nén/co giãn ảnh inline & Cảnh báo vượt giới hạn 25MB.
- [x] **E1 [P1]**: Vòng đời họp iTIP/iMIP (`METHOD:REQUEST/REPLY/CANCEL`): gửi mời `.ics`, cập nhật/huỷ họp & thống kê RSVP.
- [x] **E2 [P1]**: Sự kiện lặp lại RFC 5545 `RRULE` (1 buổi vs cả chuỗi) & Cửa sổ Nhắc lịch nổi (`Snooze / Dismiss`).
- [x] **F1 [P1]**: Nhóm liên hệ / Danh sách phân phối (`Contact Groups`) bung tự động khi soạn thư.
- [x] **F2 [P1]**: Nhập/Xuất `.vcf` & `.csv`, Gộp liên hệ trùng (`Duplicate Merge`) & Lịch sử tương tác.
- [x] **H1 [P1]**: Trình đọc & xuất thật cho `.mbox`, `.pst`, `.olm` & Mẫu thư `.emltpl`.
- [x] **H2 [P1]**: Đăng ký `mailto:`, `.ics`, `.vcf` & Huy hiệu số thư chưa đọc (`Badge Count`) trên Dock/Tab.

#### Batch 2.4 — Bảo mật, AI nâng cao, Triage, Notes, To-Do, CalDAV/CardDAV & Autodiscover (B5–B7, C3–C6, D4–D6, E3, F3, G1–G2, H3)
- [x] **B5 [P2]**: Tìm trong thân thư (`Cmd+F`), Thu phóng cỡ chữ đọc (`Zoom %`), Dịch nhanh & Đọc thành tiếng (`Read Aloud`).
- [x] **B6 [P2]**: Cảnh báo Chống giả mạo (`SPF/DKIM/DMARC` & lệch domain) + Hiển thị nhãn `Sensitivity`.
- [x] **B7 [P3]**: Xác thực chữ ký số & Mã hoá email S/MIME (`.p7s` / `.p7m`).
- [x] **C3 [P2]**: Kéo-thả chip người nhận `To`/`Cc`/`Bcc`, `Reply-To` riêng, Alias & `Redirect / Resend`.
- [x] **C4 [P2]**: Dải cảnh báo `MailTips` trước khi gửi (ngoài tổ chức, nhóm lớn, Reply All từ Bcc).
- [x] **C5 [P2]**: Gợi ý hoàn thành câu AI (`Text Prediction` nhấn `Tab`), bảng `AutoCorrect` & Kiểm tra Alt-text.
- [x] **C6 [P2]**: Đặt nhãn `Sensitivity` & Yêu cầu xác nhận chuyển phát SMTP (`DSN`).
- [x] **D4 [P2]**: Thư mục Tìm kiếm Thông minh (`Smart Folders`) & Bộ dựng điều kiện trực quan.
- [x] **D5 [P2]**: `Ignore / Mute Conversation`, `Clean Up Thread` & `Sweep` theo người gửi.
- [x] **D6 [P2]**: Cờ theo dõi gắn ngày bắt đầu/hạn chót/nhắc chuông & CRUD Danh mục màu tuỳ chỉnh.
- [x] **E3 [P2]**: Đồng bộ Lịch 2 chiều (`CalDAV`), Múi giờ kép (`Dual Timezone`) & Trợ lý xếp lịch rảnh/bận.
- [x] **F3 [P2]**: Đồng bộ Danh bạ 2 chiều (`CardDAV`) & Tra cứu Danh bạ Tổ chức (`LDAP` + `res.partner` Odoo).
- [x] **G1 [P2]**: Phân hệ Ghi chú (`Notes`) trên `AppRail`.
- [x] **G2 [P2]**: Nâng cấp `To-Do`: Lặp lại (`Recurrence`), Việc con (`Subtasks`), Nhãn/Ưu tiên & Kéo-thả email vào `AppRail`.
- [x] **H3 [P2]**: Tự động dò máy chủ IMAP/SMTP (`Autodiscover / Autoconfig` DNS SRV & ISPDB) + Hồ sơ Tập trung (`Focus Profiles`).



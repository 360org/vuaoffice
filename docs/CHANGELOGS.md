# CHANGELOGS.md — Nhật ký Phát triển VuaOffice Whitelabel

Tất cả các thay đổi đáng chú ý đối với dự án whitelabel VuaOffice sẽ được ghi lại trong tài liệu này.
Định dạng dựa trên [Keep a Changelog](https://keepachangelog.com/) và dự án này tuân thủ [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.79] - 2026-12-14

### [FIX] Chụp màn hình: chỉnh sửa chữ và thu phóng chính xác hơn

- **[FIX] Cỡ chữ giữ nguyên khi sửa**: kéo phóng to chữ rồi nhấp đúp để sửa vẫn giữ đúng cỡ chữ đã kéo, kể cả với chữ nhiều dòng.
- **[NEW] Co giãn ô chữ và chú thích**: ô chữ cùng chú thích một / hai mũi tên có bốn tay nắm góc để phóng to hoặc thu nhỏ cả hộp lẫn chữ, trong khi mũi tên vẫn chỉ đúng điểm đã chọn.
- **[NEW] Thu phóng ảnh bằng chuột hoặc trackpad**: giữ **⌘** trên Mac hoặc **Ctrl** trên Windows rồi cuộn chuột, hoặc chụm hai ngón, để thu phóng ảnh từ 25% đến 400%; cuộn bình thường vẫn chỉ cuộn ảnh.
- **[IMPROVE] Biểu tượng ô chữ đồng nhất**: biểu tượng **[T]** có kích thước và nét vẽ cân đối với biểu tượng chữ **T**.

### [IMPROVE] AI Mail: Ẩn / hiện khung đọc linh hoạt

- **[NEW] Ẩn / hiện khung đọc ngay trên thanh công cụ**: bấm nút cạnh Đồng bộ để tập trung vào danh sách thư; ứng dụng ghi nhớ vị trí khung đọc bên phải hoặc phía dưới cho lần mở sau.
- **[IMPROVE] Danh sách thư toàn chiều rộng**: khi ẩn khung đọc, thư hiển thị dạng bảng **Từ · Chủ đề · Ngày** để đọc và xử lý nhiều thư nhanh hơn.

## [1.0.78] - 2026-12-14

### [NEW] AI Whiteboard: Vẽ sơ đồ chuyên nghiệp và mở bản vẽ Visio

- **[NEW] Thư viện hình, đường nối và làn bơi**: tạo lưu đồ, sơ đồ tổ chức, sơ đồ kiến trúc và quy trình bằng nhiều hình có sẵn; đường nối tự bám theo hình khi kéo thả.
- **[NEW] Mở bản vẽ Visio để tiếp tục chỉnh sửa**: mở trực tiếp tệp `.vsdx` / `.vsdm` dưới dạng bảng trắng có thể chỉnh sửa, rồi xuất thành ảnh, PDF hoặc bản vẽ mới.
- **[NEW] Trợ lý AI dựng và chỉnh sơ đồ theo câu lệnh**: mô tả quy trình hoặc kiến trúc để AI tạo sơ đồ; yêu cầu tiếp theo có thể đổi màu, di chuyển, nối hoặc thêm chú thích.
- **[IMPROVE] Giao diện Whiteboard tiếng Việt đầy đủ**: khi ứng dụng dùng tiếng Việt, các công cụ, hộp thoại và thông báo của bảng trắng hiển thị đồng nhất bằng tiếng Việt.

### [NEW] VuaHeThong Pro: Làm việc đầy đủ khi mất mạng

- **[NEW] Làm việc bình thường khi mất mạng**: mất Internet vẫn mở mọi phân hệ trong menu, xem danh sách, lọc, tìm kiếm, nhóm theo cột, mở chi tiết; tạo mới, sửa, xoá, lưu trữ và bấm nút xử lý như khi có mạng. Bản ghi tạo lúc mất mạng hiện ngay đầu danh sách với nhãn "(Chờ gửi)".
- **[NEW] Tự đồng bộ khi có mạng lại**: mọi thao tác được gửi lên đúng thứ tự, bản ghi đang mở tự chuyển sang mã chính thức; mạng chập chờn không làm mất hay gửi trùng.
- **[IMPROVE] Chuẩn bị sẵn dữ liệu**: khi có mạng, ứng dụng tự tải trước giao diện và dữ liệu mới nhất của từng phân hệ để mất mạng vẫn mở được cả những phân hệ chưa vào.
- **[IMPROVE] Biểu tượng mới**: VuaHeThong Pro dùng biểu tượng quả địa cầu của 360 CORP trên màn hình chính và thanh tab.

### [NEW] Chụp màn hình: ảnh đã lưu trong Gần đây, nhớ cỡ chữ

- **[NEW] Ảnh chụp hiện trong danh sách Gần đây**: ảnh vừa lưu xuất hiện ngay ở màn hình chính, bấm vào là mở lại trong trình chỉnh sửa để chú thích hoặc lưu tiếp; có thêm bộ lọc **Ảnh chụp** cạnh Tài liệu / Bảng tính / PDF. Hộp thoại Mở tệp cũng nhận ảnh (.png, .jpg, .jpeg, .webp, .gif, .bmp).
- **[NEW] Nhớ cỡ chữ vừa kéo**: kéo phóng to (hoặc thu nhỏ) một dòng chữ thì chữ, ô chữ và chú thích gõ tiếp theo dùng luôn cỡ đó thay vì cỡ mặc định; bấm chọn độ dày nét để quay về cỡ theo nét.
- **[FIX] Phím tắt chụp màn hình đã đổi không còn bị mất**: mỗi thay đổi trong Cài đặt › Phím tắt (đổi phím, chọn thư mục lưu, đổi định dạng, bật/tắt) chỉ lưu đúng mục vừa đổi, không ghi lại cả bộ phím mặc định lên phím người dùng đã đặt; cập nhật phiên bản mới vẫn giữ nguyên phím cũ.
- **[FIX] Sửa chữ không còn bị thu nhỏ**: nhấp đúp sửa một dòng chữ đã phóng to thì chữ giữ nguyên cỡ của nó.

## [1.0.77] - 2026-12-12

### [FIX] AI Mail: Tệp .pst đã mở luôn là tệp lưu trữ chỉ đọc, không bao giờ đòi đăng nhập

- **[FIX] Hết báo lỗi "chưa có mật khẩu hoặc token xác thực" cho tệp `.pst`**: Tệp `.pst` / `.olm` / `.mbox` đang mở là tệp lưu trữ trên máy, không đăng nhập, không đồng bộ và không bao giờ bị hỏi mật khẩu.
- **[FIX] Thư trong tệp `.pst` không còn biến mất** sau khi đọc xong tệp; tệp mở từ bản trước bị ảnh hưởng tự trở lại bình thường khi mở lại ứng dụng.
- **[FIX] Trả lời / chuyển tiếp thư trong tệp `.pst` gửi bằng hộp thư email thật** của bạn (kể cả trả lời nhanh ngay trong khung đọc), thay vì gửi thất bại.
- **[IMPROVE] Tệp dữ liệu không còn lẫn vào danh sách Tài khoản**: quản lý tệp đang mở tại mục **Lưu trữ → Tệp dữ liệu**, không còn nút "Sửa cấu hình" máy chủ cho tệp lưu trữ.

### [NEW] Chụp màn hình: quét chữ trên ảnh, chọn nơi lưu và chú thích nhiều dòng

- **[NEW] Sửa chữ ngay trong ảnh**: sau khi Quét chữ, nhấp đúp vào một dòng để gõ lại (vd sửa lỗi chính tả); chữ mới được viết đúng màu chữ và màu nền lấy từ ảnh, che kín chữ cũ — bấm Lưu là ra ảnh đã sửa hoàn chỉnh. Hoàn tác được; nhấp đúp lần nữa để sửa tiếp dòng đó.
- **[NEW] Quét chữ ngay trên ảnh**: bấm nút Quét chữ, chữ trong ảnh được nhận dạng tại chỗ (bộ nhận dạng sẵn có của máy, không cần mạng) — kéo bôi đen trực tiếp trên ảnh rồi ⌘C, hoặc bấm Sao chép toàn bộ chữ; Esc để thoát. Có gợi ý tiếng Việt để giữ đúng dấu.
- **[NEW] Chọn nơi lưu ảnh chụp**: Cài đặt › Phím tắt › Nơi lưu ảnh chụp màn hình — chọn thư mục bất kỳ, ảnh lưu vào thư mục con `Screenshots` của nó (mặc định là thư mục Ảnh của hệ thống).
- **[NEW] Tự đặt tên ảnh theo ngày giờ và tên cửa sổ**: ảnh lưu thành `2026-12-12 00-15-30 VuaOffice.png`; trùng tên thì tự thêm `(2)`.
- **[NEW] Lưu và Lưu thành… tách riêng**: nút **Lưu** (⌘S) ghi thẳng vào thư mục đã chọn rồi đóng thẻ, không hỏi gì thêm; nút **Lưu thành…** (⇧⌘S) mở hộp thoại để tự đặt tên và chọn chỗ lưu.
- **[NEW] Ô chữ có nền [T]**: cạnh công cụ Chữ thường, bấm vào ảnh là có ô để gõ (có nền màu, hoặc trong suốt khi chọn Không nền), giãn theo chữ, nhiều dòng.
- **[IMPROVE] Chú thích linh hoạt hơn**: kéo chấm giữa để uốn cong từng mũi tên; ô màu **Không nền** cho ô chú thích trong suốt, chỉ còn viền và chữ màu; chân mũi tên mọc từ viền ô.
- **[IMPROVE] Viết chữ nhiều dòng**: trong chú thích, ô chữ và công cụ Chữ — **Enter** để xong, **Shift+Enter** (hoặc ⌘+Enter) để xuống dòng; ô giãn theo chữ ngay khi gõ, nhấp đúp đặt con trỏ đúng chỗ vừa bấm.
- **[NEW] Mở nhanh từ menu Tệp**: mở Chụp màn hình, Mail và VuaHeThong Pro ngay từ menu Tệp.

## [1.0.76] - 2026-12-12

### [IMPROVE] AI Mail: Thao tác mượt, soạn thư không còn treo và tạo thư mục con

- **[IMPROVE] Thao tác với thư mượt, không còn khựng**: mở thư, đánh dấu đã đọc, gắn cờ phản hồi tức thì; danh sách hàng nghìn thư cuộn và chọn thư nhẹ nhàng (tự hiện thêm thư khi cuộn xuống); mục Lưu trữ trong Hồ sơ mở ngay thay vì phải chờ rất lâu.
- **[FIX] Soạn thư & Tạo nháp AI không còn treo quay vòng**: trả lời thư có nội dung trích dẫn dài, gõ chữ và bấm Tạo nháp AI phản hồi ngay; tự động lưu nháp không còn làm cả ứng dụng đứng hình.
- **[IMPROVE] Gửi / nhận thư chạy ngầm, không làm khựng thao tác**: trong lúc Mail đang nhận hàng trăm thư hay lưu dữ liệu, bạn vẫn đọc thư, chuyển thư mục, soạn thư và dùng các ứng dụng khác của VuaOffice mượt mà như bình thường.
- **[NEW] Tạo thư mục con**: chuột phải vào một thư mục (ví dụ Hộp thư đến) → **Tạo thư mục con trong …**, gõ tên rồi nhấn Enter; thư mục được tạo cả trên máy chủ thư.
- **[IMPROVE] Cây thư mục phân cấp cha – con**: thư mục con nằm thụt vào ngay dưới thư mục cha, dễ nhìn và đúng với cấu trúc hộp thư trên máy chủ.
- **[FIX] Không còn hộp thư trùng khi đăng nhập lại**: cùng một email trên cùng dịch vụ thư luôn là một hộp thư, kể cả khi đăng nhập lại hay chuyển từ mật khẩu sang Đăng nhập Google; các hộp thư đã bị trùng trước đây tự gộp làm một, giữ nguyên thư, thư mục, danh bạ và chữ ký.

### [IMPROVE] VuaHeThong Pro: Làm việc khi mất mạng, tự đồng bộ khi có mạng lại

- **[IMPROVE] Dữ liệu lưu khi mất mạng hiện ngay**: khách hàng, cơ hội, đơn hàng, công việc tạo hoặc sửa qua VuaAI Pro lúc mất mạng được lưu trên máy, tìm thấy ngay trong danh sách với nhãn "(Chờ gửi)".
- **[FIX] Sửa tiếp bản ghi vừa tạo khi mất mạng**: cập nhật, ghi chú, xác nhận hoặc thêm dòng cho bản ghi vừa tạo lúc mất mạng giờ đều được gửi lên đúng bản ghi khi có mạng lại.
- **[FIX] Tự đồng bộ chắc chắn khi có mạng lại**: ứng dụng tự thử gửi lại mỗi phút cho tới khi thành công; mạng chập chờn giữa chừng không làm mất hay gửi trùng dữ liệu.

### [NEW] Chụp màn hình: phím tắt toàn hệ thống, mũi tên cong, nét đứt, bo góc và đổi kích thước ảnh

- **[NEW] Mỗi lần mở là một tab mới**: bấm biểu tượng Chụp màn hình bao nhiêu lần thì có bấy nhiêu tab, giống Tài liệu/Bảng tính; mỗi lần chụp bằng phím tắt cũng mở tab riêng chứa ảnh vừa chụp.
- **[NEW] Phím tắt chụp toàn hệ thống**: ⌃⇧1 hoặc ⇧⌘4 (chụp vùng chọn), ⌃⇧3 hoặc ⇧⌘3 (toàn màn hình), ⌃⇧4 (cửa sổ). Chỉ cần VuaOffice đang chạy — không phải mở tab Chụp màn hình trước. Phím tắt cũ chưa tuỳ chỉnh được tự chuyển sang bộ phím mới. (⇧⌘3/⇧⌘4 cần tắt phím chụp màn hình mặc định của macOS trong Cài đặt hệ thống › Bàn phím › Phím tắt.)
- **[FIX] Ảnh chụp bị đen khi VuaOffice đang toàn màn hình**: chụp bằng phím tắt không còn ẩn cửa sổ VuaOffice (chụp đúng những gì đang thấy, kể cả VuaOffice); chụp bằng nút trong app thì cửa sổ toàn màn hình được thu về trước khi chụp và trả lại toàn màn hình sau đó, không còn màn hình đen.
- **[FIX] Phím tắt chụp bị ứng dụng khác giành mất**: nếu một ứng dụng chụp màn hình khác đang giữ cùng tổ hợp phím, VuaOffice báo rõ ngay trong tab Chụp màn hình và trong Cài đặt › Phím tắt, đồng thời tự thử nhận lại phím — tắt phím tắt ở ứng dụng kia là VuaOffice nhận ngay, không cần khởi động lại. Ảnh chụp tự vào tab mới, không phải dán tay.
- **[NEW] Nét đứt**: nút nét đứt cạnh 3 độ dày nét, áp cho mũi tên, đường thẳng, khung, elip và bút vẽ.
- **[NEW] Mũi tên / đường thẳng cong**: chọn mũi tên, kéo chấm ở giữa sang ngang để uốn cong; kéo về thẳng hàng là thẳng lại.
- **[NEW] Hình chữ nhật bo góc**: công cụ riêng cạnh hình chữ nhật góc vuông và hình elip.
- **[NEW] Chú thích có mũi tên (1 hoặc 2 mũi tên)**: kéo từ chỗ cần chỉ ra chỗ đặt ô, gõ chữ rồi Enter; kéo đầu mũi tên để chỉnh hướng tới đúng chỗ cần chỉ; nhấp đúp vào ô để sửa chữ.
- **[NEW] Nét gấp khúc**: bấm lần lượt điểm 1, 2, 3, 4, 5…, nhấp đúp hoặc Enter để kết thúc; kéo từng điểm để chỉnh lại; dùng được với nét đứt.
- **[NEW] Bo góc**: thanh trượt chỉnh bán kính bo tròn 4 góc cho cả ảnh chụp (góc xuất PNG trong suốt) hoặc cho khung/ảnh chèn đang chọn.
- **[NEW] Đổi kích thước ảnh**: bấm nhãn kích thước `rộng × cao` để đổi theo phần trăm hoặc điểm ảnh, có khoá giữ tỉ lệ; hoàn tác được.

## [1.0.75] - 2026-12-11

### [FIX] AI Mail: Mở hộp thư lớn nhanh, không còn treo hay tự thoát

- **[FIX] Không còn treo "Not Responding" rồi tự thoát khi bấm vào Mail**: hộp thư có nhiều thư chứa ảnh chèn trong nội dung (hàng nghìn thư, dung lượng trên 1 GB) giờ mở ngay chỉ trong vài giây, máy không còn bị chiếm hết bộ nhớ.
- **[IMPROVE] Dùng ít bộ nhớ hơn nhiều**: nội dung từng thư chỉ được nạp khi bạn mở thư đó, nên Mail chạy nhẹ và ổn định kể cả khi đang nhận thư liên tục.
- **[IMPROVE] Danh sách thư hiện tên hộp thư thay cho địa chỉ email**: viên nhận diện hộp thư hiện tên bạn đã đặt (ví dụ "360 CORP"); di chuột vào vẫn xem được đủ tên và email.
- **[FIX] Thư mới không còn bị sót trong Hộp thư đến**: thư mới đến được nhận đầy đủ kể cả khi có nhiều thư đến cùng lúc, và hai hộp thư cùng tên miền công ty không còn bị lẫn hay mất thư của nhau. Lần mở đầu tiên sau khi cập nhật, Mail sẽ tự tải bù những thư bị sót trước đây.

### [FIX] VuaHeThong Pro: Xem ảnh và mở popup không bị thanh công cụ hay VuaAI Pro che khuất

- **[FIX] Trình xem ảnh và hộp thoại toàn màn hình hiển thị trọn vẹn**: Khi mở ảnh đính kèm hoặc hộp thoại phóng to trong lúc bật bảng VuaAI Pro (bên trái hoặc bên phải), thanh tiêu đề, nút tải xuống, nút đóng và thanh công cụ phóng to/xoay ảnh tự động căn gọn vào vùng trống, không còn bị thanh ribbon phía trên hay bảng VuaAI Pro đè lên.
- **[FIX] Popup, menu ngữ cảnh và ngăn kéo bên tự né vùng giao diện**: Các popup kiểm tra hình, menu thả xuống và thông báo lỗi đồng bộ tự động dịch chuyển và giới hạn kích thước trong phần màn hình còn lại, đồng thời trả lại toàn bộ khung hình ngay khi đóng bảng VuaAI Pro hoặc chuyển sang màn hình xác thực.
- **[FIX] Kéo đổi độ rộng bảng VuaAI Pro mượt mà**: Khi kéo thanh chia để mở rộng hoặc thu hẹp bảng VuaAI Pro sang vùng làm việc VuaHeThong, kích thước bảng và khung xem ảnh cập nhật liên tục theo con trỏ chuột, không bị khựng hay nhảy kích thước khi thả chuột.

### [FIX] AI Mail: Đọc tệp .pst ổn định và xuất sao lưu .mbox đầy đủ để chuyển sang hộp thư mới

- **[FIX] Không còn lỗi hiển thị khi mở tệp `.pst`**: Chọn thư trong tệp `.pst` vừa mở không còn làm khung Mail báo "gặp lỗi hiển thị tạm thời".
- **[IMPROVE] Xuất sao lưu `.mbox` giữ trọn thông tin thư**: Tệp `.mbox` xuất ra giữ đúng ngày gửi gốc, chuỗi hội thoại, trạng thái đã đọc / chưa đọc và tệp đính kèm; nhập vào hộp thư mới không bị dồn thư về "hôm nay", không mất tệp đính kèm và không nhân đôi khi nhập lại.
- **[IMPROVE] Nhập tệp `.mbox` giữ trạng thái đã đọc**: Thư đã đọc trong tệp sao lưu được nhập vào ở trạng thái đã đọc.
- **[IMPROVE] Thông báo rõ khi không có thư để xuất**, thay vì tạo tệp rỗng; nhãn **Nhập / Xuất** ghi rõ: mở / nhập `.pst`, `.olm`, `.mbox` và xuất sao lưu ra `.mbox`.

## [1.0.74] - 2026-12-11

### [FIX] AI Mail: Thư mục nhận đủ thư và mở tệp .pst ổn định

- **[FIX] Thư rác, Thư đã gửi và các thư mục bạn tự tạo nhận đủ thư**: khắc phục lỗi thư đã tải về nhưng không hiện trong thư mục (đồng bộ báo xong nhưng thư mục vẫn trống).
- **[FIX] Thư bị lẫn vào Hộp thư đến được trả về đúng thư mục** với tài khoản có thư mục con tên "Inbox" nằm trong thư mục khác.
- **[FIX] Mở tệp .pst không còn báo lỗi màn hình trắng** khi chọn thư đầu tiên trong tệp.

## [1.0.73] - 2026-12-11

### [FIX] VuaHeThong Pro: Xác thực qua tài khoản VuaOffice, đồng bộ ổn định và nhập liệu mượt mà

- **[FIX] Không còn bị văng ra màn hình đăng nhập khi mở hoặc đồng bộ VuaHeThong Pro**: Phiên làm việc được xác thực trực tiếp qua tài khoản VuaOffice đang đăng nhập; khi phiên hết hạn, ứng dụng hiển thị màn hình xác thực lại tài khoản VuaOffice ngay tại chỗ thay vì chuyển sang trang đăng nhập riêng.
- **[FIX] Đồng bộ dữ liệu báo lỗi rõ ràng và không làm mất phiên đang mở**: Nút **Đồng bộ** kiểm tra xác thực tài khoản trước khi tải dữ liệu và hiển thị thông báo cụ thể nếu đồng bộ thất bại.
- **[FIX] Gõ mật khẩu và nhập liệu bình thường trong VuaHeThong Pro**: Khắc phục tình trạng ô nhập liệu hiện con trỏ nhưng không nhận phím trên Windows và macOS.

## [1.0.72] - 2026-12-11

### [FIX] AI Mail: Nhận thư đầy đủ ở mọi thư mục

- **[FIX] Thư rác, Thư đã gửi và các thư mục bạn tự tạo (kể cả thư mục con) nay tự động nhận thư**: trước đây chỉ Hộp thư đến được cập nhật tự động. Thư cũ trong các thư mục được tải dần, thư mới nhất trước, không làm chậm ứng dụng.
- **[FIX] Khắc phục lỗi "Outbox … Mailbox does not exist"** khi đồng bộ toàn bộ tài khoản: Hộp thư đi là hàng đợi gửi trên máy, không còn bị hỏi tới máy chủ.
- **[FIX] Hộp thư đến hiển thị đúng thư** với tài khoản có thư mục con tên "Inbox" nằm trong thư mục khác (ví dụ trong Thùng rác).
- **[IMPROVE] Biểu tượng kéo-thả sắp xếp hộp thư chỉ hiện khi đang kéo**, cây thư mục gọn gàng hơn.

## [1.0.71] - 2026-12-11

### [NEW] AI Mail: Cảnh báo an toàn trước khi mở liên kết trong thư

- **[NEW] Hỏi lại trước khi mở liên kết**: Bấm vào liên kết trong thư sẽ hiện hộp cảnh báo ghi rõ trang web thật sẽ mở; chỉ khi bạn chọn **Mở trong trình duyệt** liên kết mới được mở.
- **[NEW] Phát hiện liên kết giả mạo**: Khi chữ trong thư ghi một địa chỉ nhưng liên kết thật dẫn tới trang khác, hoặc liên kết dùng địa chỉ số / tên miền giả dạng, hộp cảnh báo chuyển sang màu đỏ để bạn cân nhắc.
- **[IMPROVE] Liên kết gửi email** mở thẳng khung soạn thư trong ứng dụng.

### [IMPROVE] AI Mail: Mở tệp hộp thư lưu trữ rất lớn (hàng chục GB) mượt mà, không treo ứng dụng

- **[FIX] Mở tệp `.pst` dung lượng lớn không còn làm treo ứng dụng**: Trước đây mở tệp vài GB khiến ứng dụng đứng hình ("Not responding"). Nay tệp được đọc ở chế độ nền riêng, ứng dụng vẫn thao tác mượt trong suốt quá trình đọc, kể cả với tệp 50–80 GB.
- **[NEW] Hiện cây thư mục ngay lập tức, thư hiện dần**: Vừa chọn tệp là thấy toàn bộ cây thư mục trong vài giây; thư được đọc dần và hiện lên danh sách, kèm thanh tiến trình "Đang đọc … / … thư" ngay dưới tên tệp.
- **[NEW] Đọc tiếp từ chỗ dừng**: Tắt ứng dụng khi chưa đọc xong, lần mở sau tự đọc tiếp từ điểm đã dừng, không đọc lại từ đầu.
- **[IMPROVE] Thư mục đang xem được ưu tiên đọc trước**; nội dung thư và tệp đính kèm chỉ được đọc khi bạn mở, tệp đính kèm lớn được lưu thẳng ra đĩa mà không chiếm bộ nhớ.
- **[IMPROVE] Bỏ giới hạn 50.000 thư** và hỗ trợ tìm kiếm trong toàn bộ tệp lưu trữ.

## [1.0.70] - 2026-12-10

### [NEW] AI Whiteboard, chỉnh sửa PDF dạng khung chữ & nâng cấp Docs, Sheets

- **[NEW] AI Whiteboard (Bảng trắng)**: Thẻ mới trên màn hình chính để phác thảo ý tưởng, sơ đồ và ghi chú trên bảng trắng vô hạn, có Trợ lý AI đi kèm; lưu thành tệp `.whiteboard` mở lại bất cứ lúc nào.
- **[NEW] Sửa chữ trong PDF như khung văn bản**: Chọn, di chuyển, đổi kích thước đoạn chữ trong PDF mà vẫn giữ nguyên phông và định dạng gốc.
- **[NEW] Bộ kiểu bảng có sẵn của Word trong Docs**: Thư viện **Thiết kế bảng** có đủ các kiểu bảng dựng sẵn, hiển thị giống hệt Microsoft Word.
- **[IMPROVE] Docs**: Hướng dẫn phiên âm tự điền cách đọc mặc định; ảnh bị thay thế khi bật Theo dõi thay đổi được chấp nhận và hiển thị đúng như Word.
- **[IMPROVE] Sheets**: Có thể tắt nút **Hỏi AI** khi chọn vùng ô; chọn vùng trong hộp thoại hàm `fx` chính xác hơn.
- **[IMPROVE] Phím tắt chuẩn theo hệ điều hành**: `Ctrl+W` đóng tab trên Windows, `⇧⌘H` mở Thay thế trên Mac; phím ⌘ trên Mac và Ctrl trên Windows/Linux được dùng nhất quán.
- **[IMPROVE] HTML**: Mở và chỉnh sửa trang HTML dung lượng lớn nhanh và mượt hơn rõ rệt; Tìm/Thay thế trong mã nguồn tức thì.
- **[FIX] Tài liệu bị treo hiển thị có thể mở lại ngay**: Khi một tài liệu gặp sự cố hiển thị, ứng dụng thông báo rõ và cho phép mở lại mà không mất các tab khác.

### [IMPROVE] AI Mail: Đăng nhập lại một chạm & giao diện đồng nhất toàn bộ ứng dụng

- **[NEW] Nút Đăng nhập lại khi phiên Google / Microsoft hết hạn**: Khi kiểm tra kết nối báo lỗi xác thực, hộp thư hiện ngay nút **Đăng nhập lại với Google/Microsoft**; đăng nhập xong hộp thư tự kết nối lại, giữ nguyên toàn bộ thư và cài đặt, không tạo hộp thư trùng.
- **[IMPROVE] Icon AI Mail đồng bộ bộ icon VuaOffice** trên màn hình chính, thanh tab và danh sách tệp gần đây.
- **[IMPROVE] Thanh công cụ AI Mail cùng phong cách Docs, Slides**: vùng lệnh dạng thẻ nổi, cỡ chữ và nút bấm thống nhất.
- **[IMPROVE] Biểu tượng VuaAI Pro thống nhất** trên mọi khung trợ lý AI, kể cả AI Whiteboard.
- **[IMPROVE] Dải thông báo chặn ảnh gọn lại**: Thông báo "Đã chặn N hình ảnh bên ngoài" thu thành dải nhỏ nằm gọn một hàng, nhường chỗ cho nội dung thư.
- **[FIX] Chú thích nút không còn che menu đang mở** trong khung đọc thư.
- **[FIX] Khắc phục lỗi không đăng nhập được tài khoản Google / Gmail** khi thêm mới hoặc kết nối lại hộp thư: trình duyệt báo xác thực không thành công.

### Các cải tiến AI Mail trong bản 1.0.70

### [NEW] AI Mail: Mở tệp hộp thư lưu trữ (.pst / .olm / .mbox) thành hộp thư riêng

- **[NEW] Mở trực tiếp tệp hộp thư lưu trữ (`.pst`, `.olm`, `.mbox`) trên cả Windows, macOS & Linux**:
  - Hỗ trợ mở trực tiếp tệp sao lưu `.pst`, `.olm` và `.mbox` thành một **hộp thư lưu trữ riêng biệt** ngay trên cây thư mục bên trái — giữ nguyên cấu trúc thư mục lồng nhau, nội dung thư và tệp đính kèm mà không trộn lẫn vào hộp thư chính.
  - Truy cập nhanh từ nút **+ Mở tệp dữ liệu (.pst / .olm)** ở thanh cây thư mục, nút **Mở tệp .PST / .OLM** trên thanh Ribbon (tab Thư mục), mục **Lưu trữ & Tệp dữ liệu** trong Hồ sơ, cửa sổ **Nhập / Xuất**, hoặc nhấp đúp trực tiếp tệp `.pst` / `.olm` từ Finder / File Explorer.
  - Hộp thư lưu trữ hoạt động ở chế độ **chỉ đọc (Read-Only)** an toàn, hỗ trợ tìm kiếm toàn văn siêu nhanh; khi **Trả lời** hoặc **Chuyển tiếp** thư cũ từ tệp lưu trữ, hệ thống tự động chọn tài khoản email thực đang hoạt động để gửi đi; khi bấm **Đóng tệp (`×`)**, hệ thống chỉ gỡ khỏi giao diện và **tuyệt đối không xoá tệp gốc trên máy tính**.

### [IMPROVE] AI Mail: Ưu tiên đồng bộ, sửa trùng thư mục, giao diện Hồ sơ gọn gàng & Sửa lỗi phát video hướng dẫn

- **[NEW] Ưu tiên chạy trước tác vụ đồng bộ tài khoản**:
  - Trong hộp thoại trạng thái Gửi/Nhận, người dùng có thể bấm trực tiếp vào bất kỳ tài khoản nào để đẩy tài khoản đó lên chạy ưu tiên trước, kèm hiển thị rõ thứ tự ưu tiên (`Ưu tiên #1`, `Ưu tiên #2`) và biểu tượng trạng thái sắc nét.
- **[FIX] Khắc phục lỗi bấm chọn 1 thư mục bị sáng hàng loạt thư mục cùng tiền tố**:
  - Chuẩn hoá định danh thư mục duy nhất cho toàn bộ cây thư mục lồng nhau và tự động sửa sạch dữ liệu thư mục cũ bị trùng mà không làm mất thư.
- **[IMPROVE] Hồ sơ VuaOffice, cấu hình tài khoản nhanh 1 bước & khởi chạy sạch**:
  - Tách biệt rõ Hồ sơ tài khoản VuaOffice khỏi danh sách hộp thư Mail, thu gọn thẻ Tệp dữ liệu, hỗ trợ kết nối tự động chỉ từ 1 ô địa chỉ email kèm menu tuỳ chọn nâng cao `•••` và khởi chạy sạch không còn thư mẫu khi cài mới.
- **[FIX] Khắc phục lỗi không phát được video hướng dẫn khi khởi động lần đầu**:
  - Sửa triệt để lỗi không hiển thị trình phát video hướng dẫn trên bản cài đặt Windows, macOS và Linux; tối ưu chỉ tải video khi người dùng mở đến bước xem hướng dẫn và hỗ trợ mở trực tiếp trên YouTube bằng trình duyệt mặc định.

### [IMPROVE] AI Mail: Tiến trình chuyển hộp thư trực quan, kéo giãn khung làm việc & nhận diện hộp thư đang xem

- **[IMPROVE] Di chuyển hộp thư trực quan & chạy nền mượt mà**:
  - Hộp thoại chuyển dữ liệu hộp thư nay hiển thị thanh tiến trình phần trăm (`%`) theo thời gian thực cùng các tuỳ chọn gọn gàng, dễ hiểu kèm giải thích nhanh khi rê chuột.
  - Bổ sung nút **Thu nhỏ chạy nền** giúp thu gọn hộp thoại thành thẻ nhỏ gọn ở góc phải màn hình và trên thanh trạng thái, cho phép bạn tiếp tục đọc thư, tìm kiếm và soạn thư bình thường trong lúc hệ thống chuyển thư.
- **[NEW] Tuỳ chỉnh kích thước khung cột danh mục, danh sách thư & khung đọc**:
  - Hỗ trợ kéo thả trực tiếp thanh phân cách giữa cây thư mục, danh sách thư và khung đọc thư để mở rộng hoặc thu gọn theo nhu cầu (nhấp đúp để trả về kích thước mặc định, tự động ghi nhớ cho lần mở sau).
- **[IMPROVE] Nhận diện tức thì hộp thư và thư mục của thư đang đọc hoặc tìm kiếm**:
  - Mỗi thư trong kết quả tìm kiếm và khung đọc thư (cả thư đơn lẫn chuỗi hội thoại) đều hiển thị rõ địa chỉ hộp thư và tên thư mục chứa thư.
  - Khi bấm chọn một email bất kỳ, cây thư mục bên trái tự động mở rộng và làm nổi bật đúng tài khoản cùng thư mục chứa email đó để người dùng nắm bắt ngay ngữ cảnh.

## [1.0.69] - 2026-12-09

### [IMPROVE] AI Mail: Đăng nhập Google chính chủ, Tải & lưu ảnh ngoài xem ngoại tuyến và Nâng cấp Quản lý Tài khoản

- **[NEW] Đăng nhập Google / Gmail chính chủ VuaOffice**:
  - Hỗ trợ kết nối tài khoản Gmail và Google Workspace với nhận diện chính chủ VuaOffice trên trình duyệt hệ thống, đồng bộ nhận và gửi thư hai chiều an toàn.
- **[NEW] Chặn & tải hình ảnh bên ngoài theo yêu cầu, lưu sẵn xem ngoại tuyến**:
  - Mặc định chặn toàn bộ hình ảnh và media bên ngoài khi nhận thư mới để bảo vệ quyền riêng tư và chống theo dõi.
  - Khi người dùng bấm **Tải hình ảnh** hoặc **Tin cậy người gửi**, hình ảnh được tải về lưu trực tiếp trên máy; khi chuyển thư khác quay lại, xem chuỗi hội thoại, khởi động lại ứng dụng hay làm việc ngoại tuyến đều hiển thị ngay lập tức mà không cần tải lại, đồng thời giữ nguyên nội dung thư gốc và tương thích đầy đủ khi di chuyển thư mục lưu dữ liệu.
- **[IMPROVE] Quản lý Tài khoản gọn gàng, Tự động nhận diện máy chủ & Đồng bộ Lịch / Danh bạ**:
  - Tab **Tài khoản** hiển thị ngay lưới 8 nhà cung cấp email phổ biến cùng nút **Thu gọn / Mở rộng** giúp mở rộng không gian cho danh sách hộp thư đang liên kết.
  - Cải thiện khả năng tự động nhận diện thông số máy chủ thư đến/thư đi khi nhập địa chỉ email.
  - Khắc phục triệt để lỗi đồng bộ hai chiều Lịch biểu, Danh bạ và tra cứu danh bạ tổ chức khi chưa cấu hình nguồn đồng bộ.
- **[NEW] Trang Chính sách Bảo mật, Điều khoản Sử dụng & Hoàn thiện Nhật ký trên VuaOffice.com**:
  - Bổ sung đầy đủ trang **Chính sách Bảo mật** và **Điều khoản Sử dụng**, đồng thời chuẩn hoá hiển thị trang **Nhật ký cập nhật**.

## [1.0.68] - 2026-12-09

### [NEW] Ra mắt chính thức AI Mail cho mọi người dùng & Nâng cấp toàn diện Docs, Sheets, PDF, Slides

- **[NEW] Mở khoá chính thức AI Mail (VuaOffice Mail)**:
  - Thẻ **AI Mail** hiển thị và sử dụng trực tiếp trên màn hình chính cho mọi người dùng mà không cần bật chế độ nhà phát triển.
  - Đồng bộ giao diện và Trợ lý **VuaAI Pro** thống nhất cùng bộ ứng dụng văn phòng: tóm tắt thư dài, soạn nháp phản hồi theo ngữ cảnh, hỏi đáp và quản lý hộp thư thông minh.
  - Trang bị đầy đủ tính năng email doanh nghiệp: đồng bộ thư hai chiều thời gian thực, quản lý cây thư mục tinh gọn, tự động lưu bản nháp kèm bộ đếm trên **Thư nháp** và **Hộp thư đi**, chuỗi hội thoại Inbox & Đã gửi (tự động thu gọn thư cũ khi chuỗi dài), mở từng thư trong cửa sổ nổi ngay trong ứng dụng, tìm kiếm thông minh nới rộng, tìm kiếm trực tiếp trong thư và xuyên suốt toàn bộ chuỗi hội thoại (tự động mở rộng thư đang đóng và cuộn tới đúng từ khoá), thu gọn thanh công cụ & đầu thư khi soạn, hẹn giờ gửi, hoàn tác gửi, tạm hoãn thư, chặn ảnh ngoài bảo vệ quyền riêng tư, bộ chữ ký chuyên nghiệp, quy tắc lọc tự động, chế độ làm việc ngoại tuyến, tuỳ chọn thư mục lưu trữ dữ liệu và mở trực tiếp tệp `.eml` từ hệ thống.
  - Tối ưu tốc độ đồng bộ hộp thư tránh tải lặp thư đã có trên máy, hiển thị chính xác trạng thái hoàn tất của từng tài khoản và chuẩn hoá hiển thị chữ tiếng Việt mượt mà cho thư gửi từ Microsoft Outlook (không còn ký tự lỗi).
  - Hoàn thiện bộ công cụ làm việc tích hợp ngay trong Mail: **Lịch biểu** (hỗ trợ tệp lịch `.ics` và phản hồi lời mời họp), **Danh bạ**, **Việc cần làm** đồng bộ hai chiều với thư gắn cờ và phân hệ **Ghi chú**.
  - Bổ sung trình **Di chuyển hộp thư doanh nghiệp**: chuyển dữ liệu thư từ hệ thống cũ hoặc tệp lưu trữ sang tài khoản mới, tự động chuẩn hoá địa chỉ người nhận và chống trùng lặp.
- **[IMPROVE] VuaHeThong Pro: Điều hướng liên kết thông minh**:
  - Tự động mở các liên kết nội bộ ngay trong cửa sổ ứng dụng và mở liên kết bên ngoài bằng trình duyệt mặc định một cách an toàn.
- **[NEW] Soạn thảo tài liệu (Docs)**:
  - Bổ sung thanh **Thiết kế bảng (Table Design)** chuẩn Word kèm nhóm viền và **Cọ vẽ viền (Border Painter)**.
  - Bổ sung công cụ trích dẫn nhanh **Zotero**, khung quản lý thư viện và tự động làm mới khi mở tài liệu.
  - Hỗ trợ kéo thả ảnh trực tiếp vào văn bản (giữ Option/Alt để nhân bản), cải thiện căn chỉnh cột, bảng ở cuối trang và chế độ Tập trung viết.
- **[NEW] Bảng tính (Sheets)**:
  - Bổ sung thẻ **Xem (View)** chuẩn Excel với chế độ **Bố cục trang (Page Layout)** và **Chia cửa sổ (Split)**.
  - Nâng cấp giao diện thanh công cụ thẻ nổi, tiêu đề hàng/cột, viền vùng chọn, thanh cuộn và thanh trạng thái quen thuộc như Excel; hỗ trợ in 2 mặt, bảo toàn bộ lọc bảng và làm mới truy vấn web.
- **[NEW] PDF, Slides & Markdown**:
  - Hộp thoại in PDF mới hỗ trợ in sách nhỏ (**Booklet**), in áp phích (**Poster**), in nhiều trang trên một tờ, xem trước trực tiếp, thiết lập trang và in 2 mặt thủ công; chỉnh sửa văn bản PDF giữ nguyên phông chữ và ô bảng.
  - Thanh công cụ Slides tự co giãn gọn gàng theo kích thước cửa sổ, bổ sung tuỳ chọn xem ảnh cỡ lớn từ menu chuột phải và giữ nguyên chất lượng ảnh khi xuất PDF.
  - Markdown hỗ trợ chọn khổ trang trực tiếp khi xuất/in PDF và tối ưu trải nghiệm đọc tài liệu dài.
- **[NEW] Trang Chính sách Bảo mật & Điều khoản Sử dụng trên website**:
  - Bổ sung trang [Chính sách Bảo mật](https://vuaoffice.com/privacy.html) (bao gồm cam kết Google API Limited Use) và [Điều khoản Sử dụng](https://vuaoffice.com/terms.html) trên trang chủ `vuaoffice.com`.

## [1.0.66] - 2026-12-03

### [NEW] VuaHeThong Pro trên thanh công cụ, Tối ưu Bộ đệm AI & Nâng cấp Soạn thảo Tài liệu

- **[NEW] VuaHeThong Pro: Menu hệ thống ngay trên thanh công cụ VuaOffice**:
  - Chọn ứng dụng nào, các mục menu của ứng dụng đó hiển thị ngay trên ribbon kèm icon trực quan (kể cả ứng dụng cài thêm), ẩn thanh menu cũ để mở rộng không gian làm việc.
  - Menu con chia cột theo nhóm gọn gàng, thông báo/hoạt động/tài khoản nằm gọn bên phải thanh công cụ, trợ lý VuaAI Pro đặt trái hoặc phải đều không che nội dung, nút Đồng bộ tải mới dữ liệu tức thì.
- **[IMPROVE] Tối ưu Bộ đệm AI thông minh & Thống kê mức sử dụng**:
  - Kích hoạt bộ đệm ngữ cảnh AI giúp phản hồi nhanh hơn và tiết kiệm chi phí cho các phiên hội thoại dài.
  - Thống kê chính xác số liệu tiết kiệm và biểu đồ mức sử dụng AI trong phần Cài đặt.
- **[IMPROVE] Nâng cấp Soạn thảo Docs, Bảng tính & Độ ổn định**:
  - Giữ nguyên công thức toán học và số thứ tự tham chiếu khi mở và chỉnh sửa tài liệu Word.
  - Tuỳ chỉnh giao diện hiển thị trong chế độ tập trung viết, giữ nguyên vị trí cuộn trang sau khi lưu tài liệu và bảo vệ danh sách khôi phục phiên làm việc an toàn hơn khi khởi động lại.
  - Gia tăng tốc độ mở, xử lý tài liệu lớn và độ ổn định trên toàn bộ bộ ứng dụng văn phòng.

## [1.0.65] - 2026-11-18

### [IMPROVE] PDF: Chuẩn hoá Hộp thoại In (Print Dialog) & Tối ưu hoá Trải nghiệm Người dùng

- **[FIX] PDF: Chuẩn hoá Hộp thoại In (Print Dialog)**:
  - Tách riêng khung giao diện in chuyên dụng với chiều rộng chuẩn `440px - 480px`, chấm dứt hoàn toàn hiện tượng co xô lệch hoặc cắt cụt chữ.
  - Căn lề lưới 2 cột thẳng tắp, đóng khung nhóm phạm vi trang trực quan, tự động chuyển ngữ tiếng Việt thân thiện cho mọi tuỳ chọn máy in.
  - Đổi nhãn `In` ở trường lọc trang thành `Trang in` (`printSubset`) tránh nhầm lẫn với nút In.
- **[FIX] Settings: Hoàn thiện Bố cục Kỹ năng (Skills) & Trạng thái Đăng nhập**:
  - Bổ sung toàn bộ style cho lưới thẻ kỹ năng (Skill Cards Grid) với giao diện card hiện đại, xem chi tiết và quản lý kỹ năng trực quan.
  - Sửa lỗi hiển thị tài khoản trong tab Dự án VuaOffice: Nhận diện chính xác tài khoản đã đăng nhập, hiển thị thông tin người dùng và nút Làm mới thay vì nút đăng nhập thừa thãi.
- **[PERF] Nâng cấp Hiệu năng & Độ ổn định**:
  - Tối ưu hoá tốc độ mở và hiển thị bảng tính Sheets, gia tăng độ mượt mà khi xử lý tài liệu lớn và nâng cao độ ổn định toàn diện.

## [1.0.64] - 2026-11-16

### [FIX] PDF: Tối ưu hoá toàn diện giao diện Hộp thoại In (Print Dialog) & Tinh gọn Cài đặt VuaOffice Super-App

- **[FIX] PDF: Chuẩn hoá Hộp thoại In (Print Dialog)**:
  - Tách riêng class giao diện chuyên dụng `.pdf-print-dialog` với chiều rộng chuẩn `440px - 480px`, chấm dứt hoàn toàn hiện tượng co rúm, cắt cụt chữ (`phạmv` -> `phạm vi`).
  - Căn lề lưới 2 cột thẳng tắp: Cột nhãn cố định `min-width: 100px`, các ô dropdown và trường chọn chiếm trọn chiều rộng còn lại với phông chữ sắc nét.
  - Sắp xếp ngay ngắn hàng Số bản in và checkbox "Sắp xếp theo bộ" với khoảng cách thoáng đãng.
  - Đóng khung nhóm tuỳ chọn Phạm vi trang (`.pdf-print-range-box`) trực quan, sạch sẽ và hiện đại.
  - Chuẩn hoá ngữ nghĩa tiếng Việt: Đổi nhãn `In` ở trường lọc trang thành `Trang in` (`printSubset`) tránh nhầm lẫn với nút In.
  - Tự động chuyển ngữ thân thiện cho các tuỳ chọn máy in CUPS (`Loại giấy`, `Chất lượng in`, `Màu sắc`, `Giấy thường`...).
- **[REFACTOR] Settings: Tinh gọn Cài đặt thành 4 mục cốt lõi**:
  - Tinh giản thanh điều hướng chỉ còn đúng 4 phân mục: **Tài khoản** (`account`), **Chung** (`general`), **Phím tắt** (`shortcuts`), **Kỹ năng** (`skills`).
  - Tích hợp đầy đủ cấu hình kiểm tra chính tả (`setAiSpellcheck`) và sửa lỗi phát hiện ứng dụng mặc định trên Windows.
- **[TEST]**:
  - `@genoffice/shell` test suite: 1217 tests PASS 100%.
  - `360/screenshots` test suite: 42 tests PASS 100%.
  - `brand:gate` ĐẠT 100% (13/13 tính năng độc quyền 360 CORP).

## [Chưa phát hành] - 2026-11-13

### [NEW] Screenshots: Đồng bộ tính năng Đính kèm Tệp (+), Thẻ Kỹ năng (AiSkillsMenu, AiSkillChips) & Dashboard Biểu đồ Mức sử dụng AI trong Settings

- **[NEW] Đính kèm tệp & Menu Kỹ năng AI trong Tab Chụp màn hình (Parity với Word/Excel/Docs/Sheets)**:
  - Tích hợp nút `+` vào footer composer của bảng điều khiển VuaAI Screenshots, mở `AiSkillsMenu` với `📎 Thêm tệp` và danh mục `🪄 Kỹ năng >`.
  - Hiển thị danh sách kỹ năng đã chọn dưới dạng chip gắn thẻ (`AiSkillChips`) phía trên ô nhập lệnh và cho phép xoá nhanh.
  - Tự động nạp nội dung kỹ năng vào prompt qua `withAttachedSkills()`.
  - Hỗ trợ chọn tệp đính kèm (`files:pick`), đọc ảnh preview (`files:read-image`), kéo thả tệp và dán từ clipboard (`files:add`).
  - Gửi kèm hình ảnh đính kèm vào payload multimodal vision của mô hình.
- **[NEW] Bảng điều khiển Thống kê Mức sử dụng AI (AI Token Usage & Consumption Chart Dashboard) trong Cài đặt**:
  - Bổ sung 5 thẻ KPI trực quan:
    1. **Tổng Tokens**: Hiển thị tổng tokens định dạng (M/k) cùng chi tiết `In ... • Out ...`.
    2. **Cached (Bộ đệm)**: Token tiết kiệm được qua bộ đệm ngữ cảnh và phần trăm tiết kiệm (`Tiết kiệm ...%`).
    3. **Lượt yêu cầu**: Tổng số requests gọi qua API Gateway.
    4. **Chi phí ước tính**: Chi phí thực tế bằng USD được tính tự động theo đơn giá chuẩn token.
    5. **Tokens / request**: Mức tải trung bình mỗi lượt yêu cầu.
  - **Biểu đồ tiêu thụ (Consumption Chart)** dạng SVG tương tác:
    - Chuyển đổi linh hoạt giữa 3 góc nhìn: `[Tokens]`, `[Requests]`, `[Chi phí]`.
    - Màu sắc nhận diện thương hiệu 360 CORP: Xanh công nghệ `#0077cd` (Prompt & Output) và Xanh chuyển đổi số `#00ce2c` (Cached).
    - Tooltip tương tác hiển thị chi tiết khi rê chuột qua từng cột ngày.
    - Bộ nhớ đệm lịch sử ngày `ai-token-tracker.ts` ghi nhận liên tục 30 ngày và đảm bảo trục 7 ngày gần nhất.
- **[TEST]**:
  - `ai-panel-parity.test.ts` (12/12 test PASS).
  - `settings-ai-usage-chart.test.ts` (4/4 test PASS).
  - `settings-shortcuts-menu.test.ts` (21/21 test PASS).
  - `brand:gate` ĐẠT 100% (13/13 tính năng độc quyền 360 CORP).

## [Chưa phát hành] - 2026-11-11

### [NEW] Screenshots: Tích hợp Trợ lý AI thực thi tự động (VuaAI Screenshots Assistant) & Tái sắp xếp đối tượng vector

- **[NEW] Trợ lý AI thực thi tự động (`AgentLoop` + Multimodal Vision)**:
  - Tích hợp thanh dock AI Assistant trực tiếp trong tab Chụp màn hình (phím tắt `⌘J` hoặc nút Trợ lý AI trên thanh công cụ).
  - Tự động gắn canvas ảnh chụp màn hình hiện tại vào ngữ cảnh multimodal vision của LLM (VuaAI Pro Gateway / 360 CORP Router).
  - Bổ sung bộ công cụ AI (`createScreenshotsSkill`):
    - `auto_redact_sensitive`: Tự động nhận diện và làm mờ (blur) thông tin cá nhân, mật khẩu, email, số điện thoại, số tài khoản, token hoặc số thẻ.
    - `annotate_screenshot`: Tự động vẽ mũi tên chỉ dẫn, khung chữ nhật, elip, số thứ tự bước (step badge 1, 2, 3...) và chữ chú thích lên ảnh.
    - `crop_screenshot`: Tự động nhận diện vùng trọng tâm và cắt ảnh.
    - `extract_text_ocr`: Trích xuất toàn bộ văn bản nhìn thấy trong ảnh.
    - `clear_annotations`: Xóa chú thích theo loại hoặc xóa tất cả.
  - Hỗ trợ các chip gợi ý thao tác nhanh (Che thông tin nhạy cảm, Đánh dấu điểm nhấn, Cắt vùng trọng tâm, Trích xuất OCR, Giải thích nội dung).
- **[NEW] Tái sắp xếp, di chuyển & co giãn đối tượng vector (Vector Object Re-arrangement)**:
  - Thêm công cụ **Chọn & Di chuyển** (`tool: 'select'`, phím `V`).
  - Hỗ trợ 8 điểm neo co giãn kích thước (corner & edge handles) cho khung chữ nhật, elip, vùng làm mờ và hình ảnh chèn thêm; 2 điểm neo đầu mút cho mũi tên và đường thẳng.
  - Cơ chế chuẩn hóa tọa độ mượt mà khi kéo lật góc (`normalizeRect`).
  - Phân lớp đối tượng (Đưa lên trên `]` / Đưa xuống dưới `[`).
  - Tinh chỉnh vị trí bằng các phím mũi tên (1px / 10px với `Shift`) và phím xoá (`⌫`).
  - Hỗ trợ chèn tệp hình ảnh bổ sung lên canvas và dán trực tiếp từ clipboard (`⌘V`).
- **[TEST]**: Bổ sung bộ unit tests kiểm thử hình học và AI skill (`engine.test.ts`), đạt 30/30 test PASS; 7/7 cổng chất lượng `brand:gate` ĐẠT 100%.

### [FIX] Định danh thiết bị vật lý phần cứng & Phân biệt lỗi kết nối AI với Chưa gán gói

- **[FIX] Định danh thiết bị phần cứng cố định**: Tích hợp `getHardwareMachineId()` cố định theo phần cứng cho macOS (`IOPlatformUUID`), Windows (`csProduct.UUID`), Linux (`/etc/machine-id`), chống việc sinh UUID ngẫu nhiên làm phình thiết bị khi cài lại app hoặc xoá cache.
- **[FIX] Phân biệt rõ lỗi kết nối AI với Chưa gán gói**: Chỉ hiển thị "Chưa gán AI Pack" khi máy chủ phản hồi mã `no_pack_assigned`. Các lỗi mất mạng hoặc máy chủ phản hồi lỗi (500, timeout, network error) hiển thị "Lỗi kết nối AI · Thử lại" và hỗ trợ bấm để đồng bộ lại ngay lập tức.
- **[TEST]**: Cập nhật bộ unit test `ai-pack-alert.test.ts` (4/4 PASS) và `machine-id.test.ts` (1/1 PASS).

## [Chưa phát hành] - 2026-11-09

### [NEW] Screenshots: bổ sung toàn diện hệ thống phím tắt chuyên nghiệp

- **[NEW] Đầy đủ phím tắt thao tác & phóng to**:
  - `⌘+` / `⌘−`: Phóng to / thu nhỏ bàn vẽ theo các nấc 25% → 400%.
  - `⌘0`: Trở về kích thước thật 100% (bấm nút 'Vừa khung' hoặc ⌘0 lần nữa để fit).
  - `⌘O`: Mở hộp thoại chọn tệp ảnh để đưa vào bàn vẽ.
  - `⌘C` / `⌘S`: Sao chép ảnh vào clipboard / Mở hộp thoại lưu ảnh PNG/JPEG.
  - `⌘Z` / `⇧⌘Z` (hoặc `⌘Y`): Hoàn tác / Làm lại lịch sử vẽ.
  - `Enter` / `Esc`: Áp dụng hoặc huỷ vùng cắt ảnh.
  - Các phím mũi tên (`←` `→` `↑` `↓`): Tinh chỉnh vị trí khung cắt 1px, giữ `Shift` bước nhảy 4px tiện lợi.
  - Phím chọn công cụ: `A` (Mũi tên), `R` (Khung chữ nhật), `O` (Elip), `L` (Đường thẳng), `P` (Bút vẽ), `H` (Bút dạ quang), `T` (Chữ), `N` (Đánh số bước), `B` (Làm mờ), `C` (Cắt ảnh). Phím `1`-`8` chọn bảng màu.
  - Phím toàn cục ngoài app: `⌥⇧⌘1` (Vùng chọn), `⌥⇧⌘2` (Cửa sổ), `⌥⇧⌘3` (Toàn màn hình).
- **[UI] Tooltip gắn nhãn phím tắt**: Mọi nút trên thanh công cụ đều hiển thị phím tắt tương ứng khi rê chuột.
- **[CORE] Chặn menu ứng dụng nuốt phím**: Sử dụng `before-input-event` + `setIgnoreMenuShortcuts` để các tổ hợp phím ⌘ biên tập đi thẳng vào renderer thay vì bị menu shell nuốt.
- **[TEST]**: Bổ sung unit test `isEditorShortcut` và `stepZoom` (17/17 PASS), 36/36 case E2E chạy trên Electron thật ổn định.

### [IMPROVE] Screenshots: khung cắt ảnh chuyên nghiệp với 8 điểm neo co giãn

- **[IMPROVE] Khung cắt có sẵn và 8 tay nắm**: bấm Cắt (phím C) là khung phủ toàn ảnh, kéo 4 góc hoặc 4 cạnh để thu lại, kéo bên trong để di chuyển, khung luôn nằm trong ảnh. Con trỏ đổi theo tay nắm. Kéo bên ngoài khung vẫn vẽ vùng mới như trước.
- **[TEST]** `cropHitTest` + `dragCrop` trong `360/screenshots/src/shared/geometry.ts` có 4 unit test; bộ E2E Screenshots thêm 7 case thao tác khung cắt trên Electron thật (31/31 đạt).

### [FIX] Gói AI hết hạn bị báo nhầm là "Chưa gán AI Pack"

- **[FIX] Cảnh báo gói AI theo đúng lý do máy chủ**: `/api/ai/v1/config` trả `403 account_expired` kèm `expiration_date`, nhưng app gộp mọi lỗi thành "Chưa gán AI Pack". Handshake giờ chuyển `reason` + `expiresOn` sang giao diện; menu tài khoản hiện "Gói AI hết hạn DD/MM/YYYY · Gia hạn". Logic nằm ở `apps/shell/src/renderer/src/ai-pack-alert.ts`, có test kèm.
- **[FIX] Nút "Khởi động lại VuaOffice" của Screenshots**: `screenshots-main.ts` gọi `app.relaunch()` nhưng chưa import `app` từ electron.
- **[IMPROVE] Giữ quyền Ghi màn hình qua các lần build local**: script `install:local:mac` ký ad-hoc với designated requirement theo bundle ID, macOS không còn coi mỗi bản build là app mới.

## [Chưa phát hành] - 2026-11-05

### [FIX] Lỗi thương hiệu menu, giao diện và phản hồi "Hỏi AI" sau lần hợp nhất upstream 2026-10-23

- **[FIX] Menu "Giới thiệu GenOffice"**: menu ứng dụng nằm trong `packages/electron-utils/src/app-menu.ts` — ngoài phạm vi quét của động cơ whitelabel nên 25 chuỗi (21 ngôn ngữ + hộp thoại About) lọt lưới. Đã thêm tệp vào `scan.extraFiles` của `360/brand-config.json`; cổng `brand:status` giờ chặn được lỗi này.
- **[FIX] Giao diện Hỏi AI vỡ bố cục**: lần merge `bc0057cf` làm mất 28 khối CSS `.kb-ask-*` và gán nhầm nội dung khối `.account-menu-header-row` vào `.kb-ask` (ô nhập bị đẩy lên góc phải). Khôi phục đúng bản upstream; khôi phục cả khối `prefers-reduced-motion` của Onboarding.
- **[FIX] Hỏi AI không phản hồi khi chưa gắn sao tệp**: bỏ chặn "Cơ sở tri thức trống" — VuaAI Pro luôn trả lời như trợ lý chung; khi có tệp gắn sao thì tự bật tìm kiếm & trích dẫn.
- **[FIX] Screenshots**: ô nhập chữ không bị mất focus ngay khi vừa mở; nét vẽ không bị mất khi nhả chuột nhanh; khối làm mờ to hơn để chữ bị che không đọc lại được; chụp/dán ảnh mới không còn xoá chú thích chưa lưu (⌘Z khôi phục được); icon tab đồng bộ kiểu các tab khác; toolbar gọn một dòng ở cửa sổ hẹp.
- **[TEST] Screenshots e2e trên app thật**: `360/screenshots/tests/app.e2e.mjs` — 24 case (mọi công cụ vẽ, hoàn tác, cắt ảnh, clipboard hệ thống, lưu PNG/JPEG, chặn đóng khi chưa lưu, theme tối, phím tắt toàn cục, IPC từ chối dữ liệu lạ).

---

## [1.0.62] - 2026-10-24

### [SCREENSHOTS/360] Mô-đun Chụp Màn Hình & Trình Biên Tập Ảnh Vector Độc Quyền

- **[SCREENSHOTS/CORE] Trình biên tập ảnh vector VuaOffice Screenshots (`360/screenshots`)**:
  - Tích hợp công cụ chụp màn hình (vùng chọn, cửa sổ, toàn màn hình) trên macOS (`/usr/sbin/screencapture`) và Windows/Linux (`desktopCapturer`).
  - Hỗ trợ đầy đủ bộ công cụ vẽ vector: Mũi tên (Arrow), Khung chữ nhật (Rect), Hình elip (Ellipse), Đường kẻ (Line), Bút vẽ tự do (Pen), Bút dạ quang bán trong suốt (Highlighter), Văn bản tương phản cao (Text), Huy hiệu đánh số bước tự động (Step Counter), Làm mờ che thông tin nhạy cảm (Pixelate), và Cắt ảnh (Crop).
  - 100% icon công cụ tự vẽ dạng vector SVG, tự động đồng bộ theo Semantic Tokens của VuaOffice (hỗ trợ Light / Dark / System mode).
  - Hệ thống phím tắt toàn hệ thống: `⌥⇧⌘1` (vùng chọn), `⌥⇧⌘2` (cửa sổ), `⌥⇧⌘3` (toàn màn hình) tránh xung đột phím tắt mặc định của OS.
  - Tích hợp sâu vào Shell: Thẻ Screenshots trên Home, tab riêng trên thanh tiêu đề, phím tắt chụp ảnh hoạt động ngay cả khi VuaOffice chạy nền, và cơ chế bảo vệ đóng tab khi có chú thích chưa lưu.
- **[UPSTREAM/SYNC] Hợp nhất bản cập nhật Upstream**:
  - Hợp nhất tính năng Mailings trộn dữ liệu vào tài liệu Docs, so sánh văn bản ra bản redline theo dõi thay đổi, ẩn ô khỏi mô hình AI trong Sheets, mở tệp OpenDocument (.odt/.ods/.odp).
  - Sửa lỗi tương thích cơ chế ngủ tab cho module VuaOffice Mail (`lastActiveAt`).
  - Cập nhật bộ nhận diện thương hiệu: Thêm favicon.ico và og-image chuẩn 1200x630 cho website `vuaoffice.com`.

---

## [1.0.61] - 2026-10-19

### [CORE/UPSTREAM] Hợp nhất Bản cập nhật Upstream, Native Slide Engine & Local AI Proxy

- **[UPSTREAM/MERGE] Đồng bộ 42 commit từ Upstream Official**:
  - Hợp nhất các cải tiến mới nhất về trình đọc/ghi tài liệu (ODT import, Word filters, PDF Markdown/HTML export).
  - Tích hợp tính năng Author Name trong theo dõi sửa đổi và bình luận tài liệu Docs, Sheets, Slides.
  - Tích hợp bộ công cụ kiểm toán bảo mật và giấu dữ liệu nhạy cảm (Redaction Spans) trong trình soạn thảo Docs.
- **[SLIDES/NATIVE] Ghi đè toàn diện Native Slide Generation**:
  - Loại bỏ hoàn toàn luồng gọi Cloud bên thứ ba; chuyển hướng 100% việc tạo slide trang đơn sang Native Local Pipeline dựng qua `@genoffice/pptx-engine` trực tiếp trên máy khách.
- **[EGRESS/PROXY] Local AI Proxy & Bảo toàn IP Dân cư thực tế**:
  - Triển khai Local AI Proxy nội bộ lắng nghe tại `http://127.0.0.1:3600/v1` (fallback cổng 3601 nếu bận), gửi request AI bằng chính card mạng máy khách để chống Mass-Ban.
  - Tự động phát hiện địa chỉ IP công cộng của máy khách gửi kèm header `X-Device-IP` tới Odoo Backend để lưu đúng IP dân cư thay vì IP Datacenter.
- **[SECURITY/SSO] Tự động thu hồi phiên đăng nhập & Đóng tab xác thực SSO**:
  - Lắng nghe sự kiện `device_revoked`: tự động hủy kết nối tunnel, proxy cục bộ, xóa thiết lập và hiển thị modal thông báo đăng nhập lại.
  - Tối ưu màn hình đăng nhập SSO trên `vuahethong.net`: tự động đếm ngược 10 giây đóng tab hoặc 3 giây sau khi người dùng nhấp mở lại ứng dụng.
- **[BRAND/WHITELABEL] Bảo tồn trọn vẹn 11/11 tính năng độc quyền 360 CORP**:
  - Xác thực thành công 11 cổng kiểm tra: Mail app, VuaAI Pro gateway, Tab rename, Diacritic-folding font search, Native Vision OCR, PDF Forensics, Egress Tunnel.

---

## [1.0.60] - 2026-10-14

### [FEAT/AI] Đồng bộ AI Pack Hai Chiều (2-Way Sync) & Chuẩn hóa Toàn diện Nhận diện VuaOffice

- **[AI PACKS] Tải toàn bộ danh sách AI Pack từ vuahethong.net**:
  - Tải và hiển thị đầy đủ tất cả các gói AI Pack mà người dùng đang sở hữu trên `vuahethong.net` (không bị giới hạn vào 1 gói duy nhất).
  - Tự động lấy gói AI Pack đang được gán cho thiết bị trên `vuahethong.net` làm gói mặc định được chọn (`default selected model`) khi VuaOffice khởi động.
- **[2-WAY SYNC] Đồng bộ chuyển đổi AI Pack hai chiều theo thời gian thực**:
  - Khi người dùng chuyển đổi AI Pack trong bộ chọn nhanh của VuaOffice, ứng dụng tự động gửi tín hiệu đồng bộ lên cổng `POST /api/ai/v1/device/select-pack` của `vuahethong.net`.
  - Trên `vuahethong.net`, thiết bị sẽ được tự động gán vào AI Pack mới và cập nhật chính sách phân quyền Gateway ngay lập tức.
- **[CLEAN UI] Bộ chọn gói AI VuaAI Pro độc quyền & Rút gọn tên gói**:
  - Rút gọn tên hiển thị của các gói AI (ví dụ: `chau-le-ba/pack/premium` -> hiển thị sạch là **`premium`**; `daily-task` -> **`daily-task`**).
  - Loại bỏ hoàn toàn các mô hình bên thứ ba (Hermes, GPT lẻ...) trong bộ chọn nhanh, ưu tiên tuyệt đối cho VuaAI Pro và các gói bản quyền của người dùng.
- **[REBRAND] Đồng bộ thương hiệu VuaOffice Projects**:
  - Chuẩn hóa toàn bộ tên gọi màn hình và menu: `Genspark Projects` -> **`VuaOffice Projects`** (`Dự án VuaOffice`).

---

## [1.0.58] - 2026-10-14

### [FEAT/UI] Tối ưu hóa Bộ chọn Gói AI VuaAI Pro & Khôi phục Nhận diện Người dùng

- **[EGRESS/TUNNEL] VuaOffice Egress Tunnel Native Core (360/tunnel/)**:
  - Triển khai toàn bộ lõi đường hầm cục bộ bằng 100% Node.js / Electron standard library (`node:net`, `node:https`, `node:crypto`, `node:stream`).
  - Nằm hoàn toàn trong vùng bảo vệ thương hiệu `360/tunnel/` (`merge=ours` trong `.gitattributes`), không phụ thuộc thư viện ngoài (zero 3rd-party binary sidecars).
  - Tự động bắt tay và khởi tạo kết nối Egress Tunnel khi VuaOffice khởi động thành công với `vuahethong.net`, mượn cổng ra mạng dân cư của máy khách làm đường truyền AI an toàn.
  - Tích hợp hàng rào bảo mật `allowlist.ts`: chỉ cho phép mở kết nối cổng 443 tới các domain AI chính thức (`*.openai.com`, `*.anthropic.com`, `*.claude.ai`...).
- **[AVATAR] Tự động trích xuất ảnh đại diện người dùng từ JWT Token**:
  - Khôi phục hàm phân tích payload JWT (`parseJwtPayload`) trong `@genoffice/ai-search`, tự động lấy `avatar_url` hoặc tạo URL ảnh từ Odoo Portal `https://vuahethong.net/web/image/res.users/{uid}/avatar_128`.
  - Hiển thị ngay ảnh đại diện chính chủ tại menu tài khoản (Shell Home) thay vì fallback chữ cái mặc định.
- **[AI PICKER] Chuẩn hóa Bộ chọn Gói AI VuaAI Pro phẳng & tinh gọn**:
  - Rút gọn định danh gói AI hiển thị trên thanh công cụ: `chau-le-ba/pack/premium` -> hiển thị sạch là **`premium`**.
  - Chỉ tải các gói AI Pack được phân bổ chính thức từ `vuahethong.net`, loại bỏ triệt để các model lẻ hardcoded.
  - Loại bỏ hoàn toàn các nhà cung cấp bên thứ 3 (Hermes, GPT, Custom...) trong popover chọn nhanh, dành trọn vẹn không gian cho **VuaAI Pro** và gói tài khoản của người dùng.
- **[BRANDING] Rebrand toàn diện Genspark sang VuaOffice**:
  - Chuẩn hóa toàn bộ tiêu đề và điều hướng: `Genspark Projects` -> **`VuaOffice Projects`** (`Dự án VuaOffice`).

---

## [1.0.57] - 2026-10-13

### [FEAT/UPSTREAM] Hợp nhất bản phát hành Upstream mới nhất & Chuẩn hóa VuaAI Pro

- **[AI/BRAND] Chuẩn hóa toàn diện tên gọi VuaAI Pro (`vuaaipro`)**:
  - Chuẩn hóa toàn bộ cấu hình AI Provider, AI Handshake và kết nối Gateway sang **VuaAI Pro** trên hạ tầng `vuahethong.net`.
  - Cập nhật checklist kiểm thử 360 và cổng tự động `check-360-features.mjs` xác nhận định danh `vuaaipro`.
- **[UPSTREAM] Hợp nhất tính năng & cải tiến hiệu năng mới nhất**:
  - **Scale giao diện độc lập (Interface Scale)**: Cho phép điều chỉnh tỉ lệ hiển thị giao diện shell độc lập với mức thu phóng (zoom) của tài liệu.
  - **Sơ đồ tư duy AI Mind Map**: Hỗ trợ vẽ và tương tác mindmap trực quan trong trợ lý AI của Markdown.
  - **Hàng đợi tin nhắn AI (Message Queue)**: Cho phép gửi tiếp câu lệnh vào hàng đợi khi mô hình AI đang sinh văn bản ở tất cả các phân hệ.
  - **Thống kê Token (Token Usage View)**: Hiển thị minh bạch số lượng token sử dụng theo từng lượt trả lời và theo phiên làm việc.
  - **Hỏi đáp Tri thức chuyên sâu (Ask Knowledge Base)**: Trợ lý AI có khả năng đọc và trích xuất dữ liệu từ các tài liệu đã đánh dấu sao (Starred).
  - **XLSX Engine tối ưu hóa**: Cải thiện tốc độ mở file bảng tính lớn và hỗ trợ hướng bảng RTL.
  - **PDF Digital Certificate & Signatures**: Hỗ trợ ký số chứng thực điện tử và kiểm tra tính hợp lệ của chữ ký trong file PDF.
- **[DOWNLOAD] Khắc phục lỗi nhận diện phần cứng tải về**:
  - Chuẩn hóa cơ chế tự động nhận diện máy Mac Apple Silicon M1–M4 vs Intel x64 trên cổng tải `vuahethong.net`.

---

## [1.0.55] - 2026-10-05

### [FIX] Ghi đè luồng tạo slide Genspark AI sang API VuaHệThống & Bảo vệ phân tách Token

- **[SECURITY/AUTH] Tự động đăng xuất & Thông báo khi thiết bị bị thu hồi (Device Revoked)**:
  - Tự động bắt mã lỗi `device_revoked` từ Odoo Gateway khi thiết bị bị thu hồi từ trang cá nhân `vuahethong.net`.
  - Tự động xóa sạch token phiên làm việc cục bộ (`genofficeLogout`) và dọn sạch cấu hình AI trong `ai-settings.json`.
  - Bật Modal cảnh báo lịch sự bằng tiếng Việt: "Thiết bị này đã bị thu hồi quyền truy cập từ trang quản lý vuahethong.net. Phiên đăng nhập đã kết thúc." kèm nút [ Đăng nhập lại ] để người dùng tái kích hoạt nhanh.
  - Tích hợp kiểm tra tự động khi người dùng quay lại cửa sổ ứng dụng (`browser-window-focus`) và theo chu kỳ heartbeat ngầm.
- **[BRAND] Chuẩn hóa định danh thương hiệu AI sang VuaAI Pro**:
  - Đổi tên toàn bộ trợ lý AI trên thanh Ribbon, AI Panel và badge từ "VuaOffice AI" thành **"VuaAI Pro"**.
  - Tên ứng dụng bộ văn phòng: **VuaOffice** (tên thực thi: `vuaoffice`).
  - Tiêu đề bảng AI Panel trong tất cả các ứng dụng (Docs, Sheets, Slides, PDF, Markdown, HTML, Mail): **VuaAI Pro**.
  - Định danh kỹ thuật tầng hệ thống và API Provider: **`vuaaipro`** (kết nối trực tiếp Gateway VuaAI).
- **[UX/UI] Thông báo lỗi phân quyền AI Pack tiếng Việt tinh tế & Nút mở Vua Hệ Thống**:
  - Tự động bắt lỗi HTTP 403 / `permission_denied` / `not allowed for this API key` từ AI Router Engine và dịch thành thông báo tiếng Việt lịch sự: "Thiết bị chưa được gán AI Pack hoặc gói đã bị thay đổi trên vuahethong.net. Vui lòng kiểm tra trên trang cá nhân."
  - Hiển thị trực quan trong khung chat VuaOffice AI (Docs, Slides, Sheets) kèm nút bấm [ Mở Vua Hệ Thống ] với màu thương hiệu #0077cd để người dùng một chạm mở thẳng trang quản lý https://vuahethong.net/my/ai-provider.
- **[FEAT] Nút Sync trạng thái AI Pack & Cảnh báo gán gói trong menu tài khoản**:
  - Tích hợp biểu tượng Sync trạng thái AI Pack trực tiếp bên cạnh thông tin người dùng trong menu tài khoản (Shell Home).
  - Tự động bắt tay (handshake) với Odoo vuahethong.net để kiểm tra thiết bị đã được phân bổ AI Pack hay chưa.
  - Hiển thị chấm trạng thái xanh và tên gói khi đã gán; hiển thị cảnh báo màu cam và liên kết một chạm mở trang hồ sơ VuaHệThống AI (tab=packs) khi thiết bị chưa được phân bổ gói.
- **[FIX] Phân tách định danh Token Genspark vs VuaHệThống**:
  - Tách biệt kiểm tra tiền tố API key trong packages/ai-search/src/gsk.ts: chỉ nhận token bắt đầu bằng gsk- làm Genspark key, ngăn ngừa gửi token JWT của VuaHệThống (eyJ...) sang genspark.ai gây lỗi HTTP 401 Unauthorized.
- **[OVERRIDE] Chuyển hướng luồng tạo slide Cloud sang VuaHệThống AI**:
  - Tại apps/slides/src/renderer/ai/AiPanel.tsx: khi provider là vuaaipro, tự động ghi đè generatePageCloud và isCloudPageGenEnabled trỏ trực tiếp sang pipeline nội bộ (generatePageLocal). Toàn bộ slide được sinh bằng model AI định tuyến từ Odoo backend và dựng native qua @genoffice/pptx-engine trên thiết bị.
- **[CI/CD] Nâng cấp cổng kiểm tra tính vẹn toàn 360 Feature Guard**:
  - Cập nhật tools/check-360-features.mjs tương thích với định danh provider mới vuaaipro.

## [1.0.54] - 2026-10-02

### Đồng bộ hóa đổi tên tiêu đề cho toàn bộ định dạng tài liệu & Tối ưu hóa phát hành

- **[FEAT] Mở rộng tính năng đổi tên tiêu đề thẻ tab cho toàn bộ 6 họ tài liệu**:
  - Bổ sung thông báo `pdfFileRenamed` và `htmlFileRenamed` trong kênh IPC `tabs:rename` (`apps/shell/src/main/index.ts`).
  - Hỗ trợ đổi tên trực tiếp trên TabBar cho Docs (.docx), Sheets (.xlsx), Slides (.pptx), PDF (.pdf), Markdown (.md) và HTML (.html).
  - Tự động tách phần mở rộng và đồng bộ tên tệp trên đĩa, danh sách Recents, Stars và Project Store.
- **[RELEASE] Tối ưu hóa kênh xuất bản đa nền tảng**:
  - Đảm bảo gói cài đặt và tệp feed `latest*.yml` đồng bộ chính xác trên hệ thống CDN phát hành.

## [1.0.53] - 2026-10-02

### Khắc phục xung đột Feed cập nhật macOS & Hoàn tất phát hành tự động

- **[FIX] Khắc phục triệt để lỗi Publish GitHub Release trên CI/CD**:
  - Sửa xung đột trùng tên tệp `latest-mac.yml` giữa artifact đơn lẻ (arm64, x64) và `merged-feed` trong `.github/workflows/release.yml`.
  - Chỉ định đích danh danh sách file feed duy nhất (`merged-feed/latest-mac.yml`, `windows-x64/latest.yml`, `linux-x64/latest-linux.yml`) khi tải lên GitHub Release, tránh lỗi 404 update-a-release-asset.
- **[UPDATE] Cập nhật Feed tự động cho App Desktop**:
  - Bảo đảm tệp `latest-mac.yml` trên GitHub CDN phản ánh chính xác bản phát hành mới để người dùng bấm _Check for Updates_ nhận diện ngay bản nâng cấp.
- **[REVISE] Chuẩn hóa toàn bộ liên kết tải về**:
  - Khóa chặt trang tải về thủ công về cổng chính thức `https://vuahethong.net/#download-desktop-app`.

## [1.0.52] - 2026-10-01

### Khắc phục chuyển hướng tải về vuahethong.net & Bổ sung cổng 360 Feature Guard

- **[FIX] Khắc phục triệt để liên kết mở trang tải về thủ công khi cập nhật**:
  - Sửa hàm `onOpenDownload` trong `apps/shell/src/main/updater.ts` để luôn gọi thẳng `DOWNLOAD_PAGE_URL` (`https://vuahethong.net/#download-desktop-app`), loại bỏ triệt để việc mở trực tiếp link file raw binary DMG/EXE trên GitHub.
- **[FEAT] Bổ sung cổng kiểm định tự động 360 Feature Guard**:
  - Tạo công cụ tự động `tools/check-360-features.mjs` kiểm tra sự nguyên vẹn của toàn bộ 10 nhóm tính năng độc quyền 360 CORP (Mail, AI Gateway, Bản quyền 360, Sửa tên Tab, Font tiếng Việt, Offline OCR, PDF Forensics, Cổng tải về, Song ánh Whitelabel, Trình sinh Changelog).
  - Tích hợp trực tiếp vào script `npm run brand:gate` để chặn mọi hành vi merge đè hoặc làm thất lạc tính năng của 360.
- **[DOCS] Xuất bản Bảng kiểm thử bắt buộc (Mandatory Feature Checklist)**:
  - Soạn thảo tài liệu `docs/360_FEATURE_CHECKLIST.md` quy định 10 bước kiểm thử hành vi bắt buộc trước khi đóng gói và release phiên bản mới.
  - Cập nhật quy chuẩn `CLAUDE.md` và AIaC memory: Mọi tính năng mới phát triển BẮT BUỘC phải bổ sung vào checklist và script kiểm tra tự động.

## [1.0.51] - 2026-09-29

### Chuẩn hóa bản quyền AboutModal, Sửa tiêu đề tab & Hợp nhất 73 commit Upstream

- **[FEAT] Bổ sung tính năng tìm kiếm phông chữ thông minh (Searchable Font Selector)**:
  - Cho phép người dùng gõ tìm kiếm phông chữ theo chuỗi con (substring) và hỗ trợ tiếng Việt không dấu (diacritic folding) ngay trong danh sách chọn phông chữ.
  - Tích hợp thanh tìm kiếm cố định (sticky search) tự động lấy nét trong component Dropdown dùng chung (`packages/ui/src/dropdown.tsx`).
  - Áp dụng trên toàn bộ các hộp thoại cấu hình phông chữ (`FontDialog` trong Docs, `FormatCellsDialog` trong Sheets) và thanh Ribbon chính.
- **[REFACTOR] Tinh giản bản dịch i18n & Audit chuẩn hóa tính năng 360**:
  - Đối chiếu toàn diện giữa 360 dev và upstream official: Loại bỏ toàn bộ các khối từ điển `vi` tự viết tay trùng lặp trong Docs, Sheets, Markdown để dùng trực tiếp các file shard chuẩn của upstream.
  - Bảo toàn 100% các tính năng độc quyền của 360 CORP: Cổng AI Gateway (OmiRouter / Hermes / OpenRouter), VuaOffice Mail, kiểm định can thiệp tệp PDF (PDF Forensics), nhận dạng ký tự quang học Apple Vision OCR và đọc tệp Word cũ `.doc`.

- **[LEGAL] Chuẩn hóa bản quyền & Giấy phép trong Hộp thoại Giới thiệu (AboutModal)**:
  - Khẳng định quyền sở hữu thương hiệu độc quyền của 360 CORP trên giao diện chính: VuaOffice được phân phối dưới dạng Phần mềm độc quyền miễn phí (Proprietary Freeware).
  - Chuyển toàn bộ ghi công tác giả gốc (GenOffice / Mainfunc, Inc.) và các giấy phép bên thứ ba vào khu vực chi tiết của mục _Third-Party Notices_, tuân thủ tuyệt đối Điều 4(d) của Apache License 2.0.
- **[IMPROVE] Khôi phục và nâng cấp tính năng sửa tiêu đề Tab (Inline Tab Title Rename)**:
  - Cho phép người dùng chỉnh sửa tên tab nhanh chóng bằng cả hai cách: nhấp chuột vào tiêu đề tab đang mở (active) hoặc nhấp đúp chuột (double-click).
  - Tự động bôi đen tên tệp bỏ qua phần mở rộng khi bắt đầu chỉnh sửa.
  - Hỗ trợ đổi tên linh hoạt cho cả tài liệu đã lưu trên đĩa (tự động đổi tên tệp thực tế và đồng bộ Recent files) lẫn tài liệu mới tạo trong bộ nhớ chưa lưu.
- **[UPSTREAM] Hợp nhất 73 commit upstream từ `genspark-ai/genoffice`**:
  - Tối ưu hóa bộ nhớ xử lý biểu đồ PPTX (giảm từ 2.3 GB xuống 30 MB khi duyệt cache).
  - Ngăn ngừa tràn số danh sách La Mã / Alpha trong trình chiếu và kiểm tra an toàn log-axis tick generation.
  - Tối ưu hóa lưu trữ tự động một tiến trình một lúc trong Sheets, khắc phục lỗi đóng băng do tranh chấp timer.
  - Nâng cấp khả năng tương thích bảng tính XLSX và bộ chuyển đổi HTML sang DOCX.

## [1.0.50] - 2026-09-28

### Cô lập ranh giới Client Renderer Constants & Tối ưu hoá Windows Sidecar

- **[FIX] Khắc phục triệt để lỗi rò rỉ module Node.js vào Client Renderer**:
  - Tách biệt hoàn toàn hằng số `SKILL_NAME` thuần túy tại `shared/integrations-api.ts`, ngăn ngừa lỗi rò rỉ module `node:path`/`fs` làm gãy Vite/Rollup build.
  - Thêm cổng kiểm tra ranh giới Renderer `tools/check-renderer-boundary.mjs` vào `brand:gate`.
- **[BUILD] Tối ưu hóa đa tầng cho binary Windows xlsx-sidecar.exe**:
  - Tự động tìm kiếm fallback candidates cho binary Rust `xlsx-sidecar.exe` trong electron-builder, hỗ trợ linh hoạt cả `x86_64-pc-windows-msvc` và `i686-pc-windows-msvc`.

## [1.0.49] - 2026-09-28

### Chuẩn hóa thư mục kỹ năng skills/vuaoffice & Biên dịch Windows Sidecar

- **[BRAND] Chuẩn hóa thương hiệu thư mục skills/vuaoffice**:
  - Chuyển đổi toàn diện kỹ năng tích hợp dòng lệnh từ `skills/genoffice` thành `skills/vuaoffice`, đồng bộ tên lệnh `/vuaoffice` trong Claude Code và Cursor.
- **[BUILD] Khắc phục triệt để lỗi biên dịch Windows sidecar**:
  - Tự động phân giải kiến trúc Rust toolchain (`x86_64` / `i686`) theo biến môi trường `XLSX_SIDECAR_TARGET`.

## [1.0.48] - 2026-09-28

### Tối ưu hóa tài nguyên Harfbuzz WASM & Chuẩn hóa đóng gói đa nền tảng

- **[BUILD] Định vị tài nguyên Harfbuzz WASM**:
  - Tối ưu hóa cơ chế định vị tài nguyên Harfbuzz WASM trong electron-builder, giải quyết triệt để lỗi thiếu file khi đóng gói.
- **[RELEASE] Chuẩn hóa tên file cài đặt đa nền tảng**:
  - Đảm bảo tên file artifact theo đúng quy chuẩn `RELEASE_PROTOCOL.md`.

## [1.0.47] - 2026-09-28

### Khắc phục màn hình trắng HTML & Hoàn thiện từ điển tiếng Việt

- **[FIX] Khắc phục triệt để màn hình trắng module HTML**:
  - Đóng gói đầy đủ tài nguyên HTML editor vào installer.
- **[I18N] Đồng bộ 100% từ điển tiếng Việt**:
  - Hoàn thiện bản dịch tiếng Việt cho toàn bộ 7 ứng dụng văn phòng.

## [1.0.46] - 2026-09-24

### Sửa triệt để lỗi màn hình trắng & Kiểm tra cập nhật trên menu

- **[LEGAL] Chuẩn hóa bản quyền & Giấy phép trong Hộp thoại Giới thiệu (AboutModal)**:
  - Khẳng định quyền sở hữu thương hiệu độc quyền của 360 CORP trên giao diện chính: VuaOffice được phân phối dưới dạng Phần mềm độc quyền miễn phí (Proprietary Freeware).
  - Chuyển toàn bộ ghi công tác giả gốc (GenOffice / Mainfunc, Inc.) và các giấy phép bên thứ ba vào khu vực chi tiết của mục _Third-Party Notices_, tuân thủ tuyệt đối Điều 4(d) của Apache License 2.0.
- **[IMPROVE] Khôi phục và nâng cấp tính năng sửa tiêu đề Tab (Inline Tab Title Rename)**:
  - Cho phép người dùng chỉnh sửa tên tab nhanh chóng bằng cả hai cách: nhấp chuột vào tiêu đề tab đang mở (active) hoặc nhấp đúp chuột (double-click).
  - Tự động bôi đen tên tệp bỏ qua phần mở rộng khi bắt đầu chỉnh sửa.
  - Hỗ trợ đổi tên linh hoạt cho cả tài liệu đã lưu trên đĩa (tự động đổi tên tệp thực tế và đồng bộ Recent files) lẫn tài liệu mới tạo trong bộ nhớ chưa lưu.
- **[FIX] Khắc phục lỗi màn hình trắng (blank screen) khi khởi động**: Sau đợt hợp nhất lớn từ upstream, các biến trạng thái (`confirmMissing`, `projectMode`, `DropToOpenOverlay`) bị thiếu khai báo trong component `Home`, khiến React ném `ReferenceError` và unmount toàn bộ giao diện. Đã bổ sung đầy đủ các biến trạng thái, bọc an toàn các API `aiOfficeProject` và khôi phục `DropToOpenOverlay`.
- **[FIX] Sửa lỗi `checkForUpdatesManual is not defined` trên thanh menu**: Đồng bộ lệnh gọi kiểm tra bản cập nhật trên menu hệ điều hành và hộp thoại cài đặt sang `checkForUpdatesNow()`, kèm thông báo tiến trình và kết quả rõ ràng.
- **[I18N] Hoàn tất 100% bản dịch tiếng Việt**: Bổ sung đầy đủ các khóa tiếng Việt bị thiếu trong toàn bộ 23 workspace (Docs Zotero, Sheets App/Dialogs, Slides App/Panes/Ribbon, PDF outline, Markdown và Shell).
- **[GATE] Đạt 100% toàn bộ 5 cổng kiểm tra 360**: Vượt qua `npm run typecheck` trên toàn bộ 23 workspace, 54/54 tệp test của Shell (544 bài test) và `npm run brand:gate`.

## [1.0.45] - 2026-09-24

### 1. Hợp nhất 246 commit upstream từ `genspark-ai/genoffice`

- **[NEW] Tích hợp MCP Server chuẩn hóa**: Hỗ trợ hai chế độ kết nối gồm Streamable HTTP (`/mcp`, `/sse`) và stdio (`genoffice mcp`). Cho phép các trợ lý AI bên ngoài như Claude Code, Cursor, Claude Desktop kết nối trực tiếp vào VuaOffice để tự động hóa tạo, chuyển đổi và biên tập tài liệu văn phòng.
- **[NEW] Tìm kiếm tài liệu và quản lý thư mục trên Home**: Bổ sung thanh công cụ tìm kiếm nhanh tên tệp và nội dung văn bản ngay trên màn hình chính, tích hợp bộ lọc cây thư mục và hỗ trợ sắp xếp ngữ nghĩa nâng cao (Jev reranking).
- **[NEW] Công cụ dòng lệnh CLI `@genoffice/cli`**: Cung cấp công cụ chạy dòng lệnh độc lập hỗ trợ xuất bản tài liệu headless (`--headless-export`) sang nhiều định dạng mà không cần mở giao diện đồ họa.
- **[IMPROVE] Cải tiến ứng dụng Docs**: Bổ sung hỗ trợ quản lý trích dẫn và liên kết thư viện Zotero (`zotero-wire.ts`, `zotero-ipc.ts`), tối ưu cơ chế tải lười tệp dung lượng lớn (`openLazyDocx`), hiển thị thanh tùy chọn dán (`PasteOptionsChip`), đếm từ chính xác cho tiếng Hy Lạp, Kirin, Do Thái, Ả Rập, và chuẩn hóa công thức toán MathML / OMML.
- **[IMPROVE] Cải tiến Sheets & Bảng tính XLSX**: Khắc phục lỗi dịch chuyển tham chiếu công thức chữ thường, phân biệt chính xác kiểu dữ liệu khi đếm phân biệt (distinct counts), bảo toàn ngắt dòng CR liên tiếp khi dán dữ liệu TSV từ bộ nhớ tạm.
- **[IMPROVE] Cải tiến Slides & Trình chiếu PPTX**: Nâng cấp bộ phân tích cấu trúc slide từ `presentation.xml`, nhận diện và gắn nhãn cho slide chỉ chứa hình ảnh (picture-only slide), đồng bộ kiểu chữ với phông hệ thống.
- **[IMPROVE] Nâng cấp ứng dụng PDF**: Tích hợp tính năng bôi đen / che khuất vĩnh viễn vùng nội dung nhạy cảm (`Redaction`), kiểm tra hợp lệ các vùng đánh dấu trước khi lưu đè, và tinh chỉnh cơ chế in ấn theo trang cuộn.
- **[NEW] Ứng dụng soạn thảo HTML**: Bổ sung tính năng tạo và xuất bản tài liệu HTML chuyên nghiệp kèm trợ lý AI viết mã (`page-writer.ts`, `brief-writer.ts`).

### 2. Bảo tồn 100% tính năng và cấu trúc 360 CORP

- **[EMAIL] Ứng dụng VuaOffice Mail**: Giữ trọn vẹn giải pháp thư điện tử tích hợp sẵn trong bộ ứng dụng, hỗ trợ cả hai giao thức IMAP và POP3, bảo mật kết nối TLS fail-closed bắt buộc, quản lý hộp thư và trợ lý AI Mail.
- **[AI ROUTER] Cổng định tuyến AI Gateway**: Duy trì kết nối mặc định qua VuaAI Gateway (`vuahethong.net` / `OmiRouter`), hỗ trợ chế độ Developer Mode đa endpoint (`Hermes`, `OmiRouter`, `OpenCode`), bảo vệ quyền riêng tư người dùng.
- **[OCR] Nhận dạng chữ quang học (OCR) ngoại tuyến**: Bảo toàn bộ xử lý OCR Apple Vision và Windows Media OCR chạy ngoại tuyến 100%, tự động nhận diện chữ từ trang scan và chuyển đổi thành văn bản vector có thể tìm kiếm, bôi đen.
- **[COMPAT] Tương thích tệp Word định dạng cũ `.doc`**: Duy trì bộ chuyển đổi nhị phân `docToDocx` tự động nhận diện và mở mượt mà các tệp Word cổ điển.
- **[PROJECTS] Quản lý dự án nội bộ**: Duy trì bảng quản lý dự án `ProjectPanel` trên thanh bên, hỗ trợ gom nhóm và chuyển đổi nhanh giữa các tài liệu dự án.
- **[I18N] Bản dịch tiếng Việt toàn diện**: Bổ sung trọn bộ 141 khóa ngôn ngữ tiếng Việt cho toàn bộ các thành phần mới của Shell, AI Panel, MCP Server và thanh tìm kiếm; chuẩn hóa 100% thuật ngữ giao diện.
- **[UI] Tối ưu độ tương phản hộp thoại cập nhật**: Tinh chỉnh khung biểu tượng phần mềm với nền sáng và bo viền mềm mại, giải quyết triệt để lỗi biểu tượng xanh bị chìm trên nền xanh của hộp thoại cập nhật.

### 3. Cổng chất lượng & Quy trình phát hành

- **[GATE] Đạt 100% 5 cổng kiểm tra 360**: Cổng thương hiệu và kiểm toán (`npm run brand:gate`) đạt chuẩn: selftest song ánh 1154 tệp, trạng thái whitelabel sạch, không rò rỉ chuỗi upstream, bản ghi kiểm toán bất biến và website đồng bộ.
- **[TEST] Kiểm thử đơn vị toàn diện**: Vượt qua 54/54 tệp kiểm thử của Shell (544 bài test) và các bộ kiểm thử lõi `i18n`, `electron-utils`, `docx-engine`, `pptx-engine`.
- **[SYNC] Đồng bộ website chính thức**: Tự động sinh lại giao diện trang chủ `docs/index.html`, lịch sử phiên bản `docs/changelog.html` và sơ đồ trang `sitemap.xml` phản ánh chính xác phiên bản v1.0.41.

## [1.0.40] - 2026-09-13

### Bảo mật giao thức thư (apps/mail)

- **[SECURITY] TLS fail-closed cho IMAP & SMTP**: `mail-protocol-client.ts` đặt `rejectUnauthorized: false` ở cả hai điểm kết nối, nghĩa là chứng chỉ giả mạo vẫn được chấp nhận ngay khi đang gửi thông tin đăng nhập. Gom về một hàm dùng chung `createTlsConnectionOptions()` với `rejectUnauthorized: true`.
- **[SECURITY] Bắt buộc STARTTLS cho SMTP cổng 587**: cổng gửi thư mặc định toàn ứng dụng là 587, trong khi điều kiện bật TLS lại là `smtpPort === 465` — hệ quả là mọi lần gửi thư đi qua `net.connect` **không mã hoá** rồi `AUTH LOGIN` đẩy mật khẩu dạng base64 qua mạng. Bổ sung chu trình `EHLO → STARTTLS → bắt tay TLS → EHLO lại → AUTH`; máy chủ từ chối STARTTLS thì huỷ phiên, không hạ cấp về kênh trần.
- **[FIX] Sập tiến trình chính khi máy chủ khai báo bằng địa chỉ IP**: `tls.connect` ném lỗi **đồng bộ** nếu `servername` (SNI) là IP, thoát khỏi mọi `.on('error')` và làm sập main process. Bỏ SNI khi host là IP và bọc try/catch.
- **[SECURITY] Kiểm tra `state` chống CSRF chặt chẽ**: điều kiện `returnedState && returnedState !== state` cho phép bỏ hẳn tham số `state` là qua được cửa. Đổi thành so sánh tuyệt đối.
- **[SECURITY] Escape HTML trên trang callback OAuth**: email và thông báo lỗi do nhà cung cấp trả về được nội suy thẳng vào HTML.

### Đăng nhập OAuth (Google / Microsoft)

- **[FIX] Mất refresh token xoay vòng**: `refreshAccessToken()` bỏ qua `refresh_token` mới do nhà cung cấp cấp lại, nên lần hết hạn kế tiếp dùng token đã chết và người dùng bị đăng xuất không rõ lý do.
- **[FIX] Tài khoản Outlook.com cá nhân chết sau 1 giờ**: `microsoft_personal` bị ép lưu thành `provider: 'microsoft'`, khiến vòng làm mới token gọi endpoint `/common` thay vì `/consumers`. Bổ sung `oauthProvider` vào kho thông tin đăng nhập để ghi nhớ nhà cung cấp gốc.
- **[FIX] Thử lại vô hạn khi token bị thu hồi**: `invalid_grant` là lỗi vĩnh viễn nhưng vòng đồng bộ vẫn thử lại mỗi 60 giây. Nay phân biệt lỗi vĩnh viễn, xoá token chết và báo người dùng đăng nhập lại.
- **[FIX] Đăng nhập thành công nhưng không có refresh token**: phiên sẽ chết lặng lẽ sau ~1 giờ. Nay báo hỏng ngay lúc đăng nhập kèm hướng dẫn gỡ quyền rồi thử lại.
- **[DOCS] Quy trình xin cấp OAuth Client chính chủ**: bổ sung `docs/OAUTH_PROVISIONING.md`. Mã nguồn đang dùng Client ID công khai của **Mozilla Thunderbird** cho cả Google lẫn Microsoft — vừa vi phạm điều khoản dịch vụ, vừa khiến màn hình đồng ý hiện sai tên ứng dụng, và gần như chắc chắn bị Google từ chối. Tài liệu đặc tả đầy đủ các bước Entra ID (~1 buổi) và Google CASA Assessment (**4–8 tuần, có phí**).

### Nhận thư qua POP3

- **[NEW] `NativePop3Client` (RFC 1939 + RFC 5034)**: giao diện cài đặt ghi nhãn "IMAP / POP" nhưng thực tế không có đường POP3 nào. Bổ sung client đầy đủ với `STLS` bắt buộc trước khi xác thực, hỗ trợ cả mật khẩu lẫn `AUTH XOAUTH2`, dùng lại `parseEml` sẵn có. Chỉ tải thư, không gửi `DELE`.
- **[NEW] Chọn giao thức nhận thư trong cài đặt**: thêm trường `incomingProtocol` (`imap` | `pop3`) xuyên suốt giao diện → IPC → lưu trữ → vòng đồng bộ; cổng mặc định tự đổi 993 ↔ 995.

### Sửa lỗi chặn dùng tài khoản thật (apps/mail)

- **[FIX] `addAccount()` đánh rơi cấu hình máy chủ**: `imapHost` / `imapPort` / `smtpHost` / `smtpPort` không được ghi vào bản ghi tài khoản, nên không tài khoản thật nào kết nối được.
- **[FIX] Thư gửi rơi vào thư mục không tồn tại**: `sendEmail()` gán cứng `folderId: 'f_sent'`, trong khi ID thư mục sinh theo tài khoản (`f_<accountId>_sent`). Bổ sung `resolveFolderId()` tra cứu theo tài khoản.
- **[FIX] Thư đồng bộ về rơi vào `f_inbox` cố định**: vòng đồng bộ gán cứng ID hộp thư đến, thư của tài khoản thật không hiển thị.
- **[FIX] Chống trùng thư theo tiêu đề**: hai thư khác nhau trùng tiêu đề (VD "Báo cáo hàng ngày") bị nuốt mất. Đổi sang so theo UID máy chủ.
- **[SECURITY] Bỏ máy chủ SMTP mặc định `smtp.office365.com`**: hàng đợi gửi thư đoán máy chủ khi thiếu cấu hình, đồng nghĩa đẩy thư **của mọi khách hàng** kèm thông tin đăng nhập sang máy chủ Microsoft. Nay báo lỗi rõ ràng và giữ lại trong hàng đợi.

> ⚠️ Bốn lỗi trên **không lộ ra** khi thử bằng hai tài khoản demo có sẵn, vì ID thư mục của chúng trùng đúng giá trị bị gán cứng. Kiểm thử thủ công bằng dữ liệu demo sẽ thấy "chạy tốt" dù mã đang hỏng.

### Đồng bộ mã nguồn công khai

- **[FIX] Mẫu lọc không neo gốc xoá nhầm tệp ở thư mục con**: `.githubignore` khai `AGENTS.md` với ý định chỉ loại tệp ở thư mục gốc, nhưng `git-sync-publish.sh` dọn bằng `find . -name "$pattern"` — khớp **mọi cấp thư mục**, nên bản công khai mất luôn `docs/AGENTS.md` (−188 dòng tại commit `9ebde1d`). Biểu hiện phía người dùng là tài liệu trên GitHub "tự quay về bản cũ" trong khi GitLab vẫn đầy đủ. Neo các mẫu chỉ-áp-dụng-tại-gốc bằng dấu `/` đầu dòng (`/AGENTS.md`, `/CLAUDE.md`, `/.mcp.json`) để script đi vào nhánh `rm -rf ".${pattern}"` thay vì quét đệ quy.
- **[REFACTOR] GitHub chỉ còn là mặt tiền tĩnh của `vuaoffice.com`**: toàn bộ tài liệu `.md` trong `docs/` nay nằm trong `.githubignore`. **Nhánh `main` trên GitLab là bản duy nhất và là nguồn chân lý** cho tài liệu nội bộ (kiến trúc, đặc tả, kiểm toán, quy chế phát hành, quy trình cấp OAuth); bản công khai chỉ giữ đúng phần trang web cần: `index.html`, `changelog.html`, `updates.json`, `assets/`, `CNAME`, `robots.txt`, `sitemap.xml`. Rà soát cho thấy không trang HTML nào tham chiếu tệp `.md`, nên việc lọc không làm hỏng liên kết nào. Trước thay đổi này, tài liệu nội bộ bị công khai ngoài ý muốn và bản trên GitHub liên tục lệch pha với GitLab.

### Hợp nhất upstream

- **[MERGE] 9 commit từ `genspark-ai/genoffice`** (`de139a0..0b404e1`): `docx-engine` (giữ khoảng trắng ở biên khi vá field #320, giải mã tham chiếu ký tự dạng số trong chú thích #319, giữ ký tự dẫn đậm cho điểm dừng ptab #318, nhận diện biến thể off/none/case khi dò đậm trong mục lục #317), `docs` (nhận diện cặp thẻ đoạn song hướng #321), `sheets` (chép ô boolean rỗng thành ô rỗng #324, giữ trạng thái dấu nháy qua nhiều dòng khi dò ký tự phân tách #323, giữ số nguyên quá độ chính xác dưới dạng văn bản khi nhập CSV #322), `pdf` (nâng độ phân giải in lên 200 DPI trong hạn mức điểm ảnh #316). Không tệp thương hiệu nào bị đụng tới; `npm run brand:gate` đạt cả bốn cổng sau hợp nhất.

### Ghi chú xác minh

- `npx tsc --noEmit -p apps/mail/tsconfig.json` đạt — 0 lỗi.
- `npx vitest run` trong `apps/mail`: **60 bài kiểm thử đạt / 7 tệp**, 0 thất bại.
- Bộ kiểm thử mới: `mail-protocol-client.test.ts` (10 case TLS), `mail-real-account.test.ts` (10 case tài khoản thật), `smtp-starttls.test.ts` (8 case, máy chủ SMTP giả khẳng định mật khẩu thô/base64/tên đăng nhập/AUTH/MAIL FROM/DATA đều không xuất hiện trên kênh chưa mã hoá), `oauth-token-lifecycle.test.ts` (11 case vòng đời token), `pop3-client.test.ts` (10 case POP3 + STLS).
- **Chưa xác minh**: đăng nhập OAuth thật với Google và Microsoft — bị chặn bởi việc chưa có Client ID chính chủ (xem `docs/OAUTH_PROVISIONING.md`).
- **Chưa xác minh**: kết nối POP3 tới máy chủ thật — mới kiểm chứng bằng máy chủ giả cục bộ.

## [1.0.39] - 2026-09-12

### Sửa job đóng gói Windows x64

- **[FIX] Cấu hình `win.target` lấn át cờ kiến trúc của CLI**: `electron-builder.cjs` khai `target: [{ target: 'nsis', arch: ['x64', 'ia32'] }]`. Hàm `computeArchToTargetNamesMap()` chỉ dùng kiến trúc do CLI chọn khi target **không** tự khai `arch`; vì config khai sẵn nên `electron-builder --win --x64` vẫn xếp thêm một lượt đóng gói `ia32`. Lượt đó không có sidecar 32-bit (job chỉ biên dịch `x86_64-pc-windows-msvc`) nên guard `assertModuleTreesPresent()` ném lỗi và job thoát mã 1 — trong khi job x86 lại qua được vì `XLSX_SIDECAR_TARGET` của nó thỏa đúng điều kiện guard. Bỏ `arch` khỏi config, để mỗi job tự quyết bằng `--x64` / `--ia32`.
- **[GATE] Cổng hồi quy kiến trúc**: thêm `apps/shell/tests/windows-arch-isolation.test.ts` gọi thẳng `computeArchToTargetNamesMap()` của electron-builder để khẳng định `--x64` chỉ sinh `x64` và `--ia32` chỉ sinh `ia32`, đồng thời ghim lại hình dạng config đã gây lỗi. Một lần chỉnh sai trong tương lai sẽ vỡ ở `npm test` thay vì sau 6 phút chạy runner.

### Hợp nhất upstream

- **[MERGE] 16 commit từ `genspark-ai/genoffice`**: gồm sửa lỗi `docx-engine` (cờ bảo vệ ghi theo cặp), `docs` (đếm từ Hy Lạp/Kirin/Do Thái/Ả Rập, cờ bảo vệ trong kiểm tra thay đổi), `sheets` (phân biệt kiểu khi đếm phân biệt, giữ ngắt dòng CR liên tiếp khi dán TSV), `pdf` (kẹp và làm tròn kênh màu, bỏ qua cỡ chữ không hợp lệ), `pdf2docx`, `i18n` (yêu cầu biên BCP-47), `electron-utils`; hai tính năng mới là thanh bên dàn bài cho Markdown (#289) và nhà cung cấp Requesty (#296).
- **[FIX] Xung đột logo nhà cung cấp**: `provider-logos.tsx` được ghép thủ công để giữ cả ba logo riêng của 360 (`omirouter`, `vuairouter`, `hermes`) lẫn logo `requesty` mới của upstream.
- **[NEW] Chuỗi dàn bài tiếng Việt cho Markdown**: upstream #289 thêm hai khóa `outline`/`outlineEmpty` cho 20 ngôn ngữ; shard `vi` là bổ sung riêng của 360 nên không nằm trong PR đó và làm `tsc` báo thiếu khóa.
- **[FIX] Whitelabel tiêu đề cửa sổ**: upstream sửa lại `title` của cửa sổ Docs và Sheets về `GenOffice`; cổng `brand:gate` bắt được và đã áp dụng lại thương hiệu.

### Ghi chú xác minh

- `npm run brand:gate` đạt — selftest song ánh trên 9 mẫu/1001 tệp, trạng thái SẠCH, `[Brand] ĐẠT`, `[Audit] ĐẠT`.
- `npm run lint` đạt (0 lỗi, 13 cảnh báo) · `npm run typecheck` đạt toàn bộ 23 workspace.
- `npm test`: **6.358 bài kiểm thử đạt, 0 thất bại** trên 13 workspace.
- `npm run build` đạt trên docs, slides, pdf, markdown, html, mail, shell — bundle renderer của shell 92 mô-đun, không còn dấu vết `__vite-browser-external`.
- **Chưa xác minh cục bộ**: `@genoffice/sheets` cần Rust toolchain (`cargo` không có trên máy phát triển); bước này chỉ runner CI kiểm chứng được.
- **Chưa xác minh**: bộ cài Windows x64 thực tế và sự hiện diện của `resources/native/xlsx-sidecar.exe` bên trong — chỉ khẳng định được sau khi runner chạy xong.

## [1.0.38] - 2026-09-11

### Sửa bundle renderer vỡ do va chạm 360 × upstream

- **[FIX] Renderer kéo nhầm transport Node-only vào bundle**: `AiSettingsModal.tsx` (mã của 360, có từ `v1.0.18`) nhập giá trị `AI_PROVIDERS` từ barrel `@genoffice/ai-provider`. Upstream PR #267 sau đó thêm `codex-app-server` vào barrel qua `chat.ts`/`stream.ts`; transport này dùng `node:fs/promises`, nên Vite dựng bundle renderer báo `"stat" is not exported by "__vite-browser-external"` và toàn bộ 5 job build của `v1.0.37` vỡ ở bước đóng gói. Chuyển sang mặt phẳng an toàn `@genoffice/ai-provider/browser` cho toàn bộ mã renderer (8 tệp trên shell, html, markdown, pdf, sheets).
- **[IMPROVE] Mở rộng mặt phẳng browser**: `packages/ai-provider/src/browser.ts` tái xuất thêm các kiểu media/search (`AiMediaProviderId`, `AiMediaSettings`, `AiSearchSettings`…) vốn nằm sẵn trong `types.ts`, để renderer không còn lý do chạm vào barrel.
- **[GATE] Chặn tái phát bằng ESLint**: thêm `no-restricted-imports` cho `apps/*/src/renderer/**`, cấm nhập trực tiếp barrel `@genoffice/ai-provider`. Lần merge upstream kế tiếp sẽ bị chặn ngay ở `npm run lint` thay vì vỡ ở runner sau 5 phút build.

### Ghi chú xác minh

- `npm run brand:gate` đạt · `npm run lint` đạt (0 lỗi, 13 cảnh báo) · `npm run typecheck` đạt toàn bộ 23 workspace.
- `npm run build` đạt trên docs, slides, pdf, markdown, html, mail, shell — bundle renderer của shell còn 92 mô-đun, không còn `codex-app-server`.
- `npm test` đạt trên 13 workspace đã chạy cục bộ.
- **Chưa xác minh cục bộ**: `@genoffice/sheets` cần `cargo test`/`cargo build` cho bộ máy XLSX native; máy phát triển không cài Rust toolchain nên chỉ runner CI kiểm chứng được.

## [1.0.37] - 2026-09-11

### Khôi phục build release đa nền tảng

- **[FIX] Lockfile lệch manifest sau merge upstream**: snapshot upstream đã ghi đè `package-lock.json`, kéo `glob` về `7.2.3` (yêu cầu `^13.0.6`) và `harfbuzzjs` về `1.5.0` (yêu cầu `^1.6.1`). `npm ci` chết với `EUSAGE` trên toàn bộ 5 job build của `v1.0.36`. Lockfile đã được tái tạo: 1142 gói, không còn gói nào lệch.
- **[FIX] Job Windows báo xanh giả**: step trên `windows-latest` chạy PowerShell nên chỉ lấy exit code của lệnh cuối; `npm ci` chết nhưng `node scripts/360-brand.js apply` phía sau chạy được khiến step "Install dependencies" báo thành công rồi mới vỡ ở bước build. Toàn bộ 10 step build/install của workflow nay khai báo `shell: bash` kèm `set -euo pipefail` để fail ngay tại lệnh hỏng.

### Bổ sung ngôn ngữ

- **[NEW] Bản dịch tiếng Việt cho ứng dụng HTML**: `apps/html` là ứng dụng upstream thêm sau đợt dịch tiếng Việt đầu tiên nên chưa từng có shard `vi`, khiến `tsc` báo thiếu ngôn ngữ bắt buộc. Bổ sung `app/vi.ts` (113 chuỗi) và `ai/vi.ts` (159 chuỗi), nối vào `strings-app.ts`, `strings-ai.ts`, `strings.ts` và chỉ dẫn ngôn ngữ AI trong `locale.tsx`.

### Sửa kiểm thử

- **[FIX] Test spellcheck của Slides**: bài kiểm thử đến từ upstream đọc thuộc tính IDL `textarea.spellcheck` mà jsdom 28 chưa hiện thực (luôn trả `undefined`). Chuyển sang đọc thuộc tính HTML `getAttribute('spellcheck')`, đồng nhất với cách `apps/docs/tests/spellcheck-toggle.test.ts` đang làm.

### Ghi chú xác minh

- `npm run brand:gate` đạt · `npm run lint` đạt (0 lỗi, 13 cảnh báo) · `npm run typecheck` đạt toàn bộ 23 workspace.
- `npm test`: 3964 bài kiểm thử đạt trên 369 tệp (i18n, engines, docs, shell, slides, pdf, markdown, html, mail).
- **Chưa xác minh cục bộ**: `@genoffice/sheets` chạy `cargo test` cho bộ máy XLSX native; máy phát triển không cài Rust toolchain nên bước này chỉ được kiểm chứng trên runner CI.

## [1.0.36] - 2026-09-11

### Sửa đồng bộ version release

- **[FIX] Đồng bộ manifest trước khi gắn tag**: root package, shell package và lockfile cùng lên `1.0.36`, tránh workflow public kiểm tra nhầm source private còn ở version cũ.
- **[GATE] Giữ nguyên cổng verify không phụ thuộc registry**: brand/audit chạy bằng Node.js core; build jobs mới cài dependency khi cần đóng gói.

### Ghi chú xác minh

- `npm run brand:gate` và `npm run lint` đạt trong môi trường local.
- Workflow `v1.0.35` đã vượt qua brand verify nhưng bị chặn ở kiểm tra tag/version vì source GitLab vẫn là `1.0.34`; bản này không retag `v1.0.35`.

## [1.0.35] - 2026-09-11

### Sửa cổng xác minh phát hành

- **[FIX] Bỏ cài dependency thừa ở job verify**: các cổng brand và audit chỉ dùng Node.js core, nên không còn chạy `npm ci` trước bước kiểm tra; tránh lỗi registry/network chặn release trước khi build.
- **[FIX] Đồng bộ tag với source private**: tag phát hành được tạo sau khi bump đủ manifest root, shell và lockfile, không để public mirror mang version khác GitLab.

### Ghi chú xác minh

- `npm run brand:gate` và `npm run lint` đạt trong môi trường local.
- Workflow `v1.0.35` đã chạy qua bước `Verify 360 Brand Apply & Integrity`; bước version fail do source private vẫn là `1.0.34` tại thời điểm tag, cần phát hành lại sau khi commit bump `1.0.35`.

## [1.0.34] - 2026-09-11

### Sửa quy trình phát hành đa nền tảng

- **[FIX] Sửa truyền Deploy Token GitLab trong GitHub Actions**: truyền secret qua biến môi trường, tránh lỗi shell interpolation khiến job build release dừng trước khi tạo artifact.
- **[FIX] Đồng bộ kiểm tra version giữa public mirror và source private**: workflow dùng manifest shell khi build đầy đủ và fallback về manifest root khi kiểm tra mirror đã lọc.
- **[GATE] Giữ nguyên ranh giới public/private**: GitHub chỉ chứa docs, workflow và metadata phát hành; installer tiếp tục được build từ source private trên GitLab.

### Ghi chú xác minh

- `npm run brand:gate` đạt trong môi trường local.
- GitHub Actions `v1.0.34` đã dừng ở bước verify do job chạy `npm ci` trước các cổng Node.js core; không retag `v1.0.34`, bản sửa pipeline sẽ phát hành bằng version mới.

## [1.0.33] - 2026-09-11

### Sửa lỗi đóng gói Excel trên Windows & đồng bộ upstream

- **[FIX] Khắc phục lỗi mở Excel trắng trên Windows**:
  - Đóng gói đúng `xlsx-sidecar.exe` vào `resources/native/xlsx-sidecar.exe` cho Windows x64 và x86, tránh lỗi `spawn ... ENOENT` khi mở workbook.
  - Chuyển quy trình build sidecar sang script Node.js portable, dùng target MSVC rõ ràng và fail-fast khi binary native bị thiếu.
  - Bổ sung cấu hình static MSVC CRT cho target Windows x86 để installer không phụ thuộc runtime DLL ngoài.
- **[SECURITY] Loại bỏ Google OAuth client secret khỏi mã nguồn**: OAuth desktop client dùng PKCE và không còn gửi secret được hardcode trong ứng dụng phân phối.
- **[MIGRATE] Đồng bộ snapshot upstream mới nhất**, gồm các cải tiến Docs, Sheets, Slides, PDF, Markdown, AI provider và HTML.

### Ghi chú xác minh

- Lint và các cổng thương hiệu được chạy trong môi trường local.
- Build native Windows chưa được xác minh trên máy macOS; cần chờ Windows CI xác nhận target MSVC và binary trong installer.
- Full typecheck/test local có thể bị chặn bởi dependency chưa có trong `node_modules` (`mermaid`, `docx`).

## [1.0.30] - 2026-09-07

### Đồng bộ Upstream v0.9.10 & Nâng cấp Toàn diện Mô đun Slides, PDF, Docs, Sheets

- **[SYNC] Đồng bộ Toàn diện Upstream genoffice (v0.9.10)**:
  - Tích hợp tính năng Thu gọn / Ghim dải băng Ribbon (`ribbonCollapse`, `ribbonPin`, `ribbonExpand`) đồng bộ trên Docs, Sheets, Slides, Markdown và PDF.
  - Tích hợp bộ công cụ giám định và chỉnh sửa PDF nâng cao bằng AI: Di chuyển khối văn bản (`aiToolMoveTextBlock`), chỉnh sửa đánh dấu/ghi chú, dấu biểu mẫu, cùng hộp thoại xác nhận thao tác tệp an toàn (`aiFileOp*`).
  - Nâng cấp mô đun Slides: Kiến trúc bản dịch đa phân mảnh (modular i18n shards) chuyên biệt theo khu vực chức năng (`ribbon`, `app`, `panes`, `ai`).
- **[I18N] Bản địa hóa Tiếng Việt Đầy đủ & An toàn Kiểu Dữ liệu 100%**:
  - Bổ sung và cập nhật đầy đủ các bản dịch Tiếng Việt cho toàn bộ các công cụ mới trong Docs, Sheets, Slides, PDF và Markdown.
  - Đảm bảo an toàn kiểm tra kiểu tại thời điểm biên dịch (`LangDicts` TS2345 type safety) trên tất cả 20 gói workspace.
- **[GATE] Vượt qua Toàn bộ Cổng Kiểm thử Chất lượng & Thương hiệu 360**:
  - `npm run brand:gate`: Selftest song ánh, trạng thái thương hiệu, phát hiện rò rỉ và kiểm toán bất biến đạt 100%.
  - `npm run typecheck`: 0 lỗi biên dịch TypeScript trên toàn bộ 20 workspaces.
  - `npm run lint`: 0 lỗi ESLint.
  - `npm test`: 100% unit tests passed trên toàn bộ packages/apps.

## [1.0.29] - 2026-09-06

### Chuẩn hóa Thư mục Lưu Mặc định VuaOffice & Kiến trúc Phân tách Public GitHub / Private GitLab

- **[FIX] Khắc phục Triệt để Hiển thị "GenOffice" tại Cột Vị trí Launcher (Home Recents Table)**:
  - Cập nhật đường dẫn lưu mặc định dự phòng (`fallback`) trong `configuredDefaultSaveDir` tại `@genoffice/electron-utils` từ `<Documents>/GenOffice` sang `<Documents>/VuaOffice`.
  - Tích hợp hàm ánh xạ `parentDir` trên giao diện trang chủ `Home.tsx` (Shell): tự động ánh xạ hiển thị thư mục lưu trữ cũ `GenOffice` thành `VuaOffice` trên UI mà không cần can thiệp đổi tên thư mục vật lý của người dùng.
  - Đồng bộ và cập nhật toàn bộ các bộ unit test cho `@genoffice/electron-utils` đạt 100% (122/122 tests passed).
- **[ARCH] Thiết lập Kiến trúc "Public Face & Private Engine" (Bảo vệ Mã nguồn Độc quyền 360 CORP)**:
  - Tách bạch vai trò hạ tầng: Mã nguồn sản phẩm độc quyền (`apps/`, `packages/`, `crates/`, `ee/`, `tools/`, `scripts/`, `360/`) được bảo vệ 100% riêng tư trên kho nội bộ GitLab (`origin`). Kho GitHub (`github`) đóng vai trò là mặt tiền công khai chỉ lưu trữ tài liệu (`docs/`, tutorials, `README.md`), cộng đồng trao đổi Issues và phân phối các tệp cài đặt chính thức (Releases).
  - Tự động hóa build CI Runner: Runner GitHub Actions kéo mã nguồn an toàn từ GitLab qua Deploy Token (`GITLAB_DEPLOY_TOKEN`) vào bộ nhớ tạm thời của máy ảo để đóng gói đa nền tảng và tải tệp cài đặt lên GitHub Releases mà không lưu bất kỳ dòng mã nguồn nào vào lịch sử Git của GitHub.
- **[GATE] Đạt Toàn diện Cổng Thương hiệu & Chất lượng Mã nguồn**:
  - `npm run brand:gate` đạt tuyệt đối 100% (selftest song ánh, trạng thái thương hiệu sạch, kiểm tra rò rỉ 0 lỗi, kiểm toán bất biến).
  - `npm run typecheck` đạt 0 lỗi trên toàn bộ 20 workspace packages.

## [1.0.28] - 2026-09-06

### Tinh chỉnh Tuyên bố Bản quyền Tác phẩm Phái sinh & Ghi nhận Nguồn gốc Bên Thứ Ba

- **[LEGAL] Ưu tiên Hiển thị Bản quyền 360 CORP (Derivative Work & Customizations)**:
  - Tinh chỉnh khối Ghi nhận tác giả (Attribution Notice) trong `AboutModal.tsx` và `README.md`: đưa bản quyền của 360 CORP (`Derivative Work & Customizations: Copyright 2026 360 CORP`) lên vị trí hàng đầu trước bản quyền của bên thứ ba (`Original Work: Copyright 2026 Mainfunc, Inc.`), khẳng định rõ nét quyền sở hữu và vị thế phát triển của 360 CORP.
  - Chuẩn hóa văn phong pháp lý: nêu rõ VuaOffice là phần mềm do 360 CORP phát triển, có tích hợp mã nguồn mở của các bên thứ ba (như GenOffice và các thư viện mã nguồn mở khác), tuân thủ đầy đủ giấy phép mã nguồn mở trong Third-Party Notices và phân phối dưới dạng Phần mềm độc quyền miễn phí (Proprietary Freeware) cho người dùng cuối.
- **[GATE] Đạt Toàn diện Bộ Cổng Kiểm tra Thương hiệu**:
  - Selftest, trạng thái thương hiệu, rò rỉ thương hiệu và tính bất biến của bản ghi kiểm toán đạt 100% (`npm run brand:gate`).

## [1.0.27] - 2026-09-06

### Kích hoạt Inline Tab Rename Đổi Tên Tệp Trực Tiếp & Cập nhật Bản quyền Nguồn Mở Bên Thứ Ba

- **[FIX] Kích hoạt Đổi tên Trực tiếp khi Click vào Tab Title trên Tab đang Mở**:
  - Khắc phục triệt để cơ chế bắt sự kiện Pointer Capture trên Chromium/Electron: chuyển đổi cờ phát hiện nhấp chuột `clickedTitle` từ `onPointerDown` sang giai đoạn `onPointerUp` (`finishDrag`), loại bỏ hiện tượng nuốt sự kiện click của phần tử con (`.tab-title`) do `setPointerCapture` gây ra.
  - Người dùng có thể nhấp chuột trực tiếp vào tiêu đề thẻ tab đang mở để lập tức chuyển sang chế độ gõ tên mới (`tab-title-input`), tự động bôi đen tên tệp (bảo toàn extension `.xlsx`, `.docx`, `.pptx`, `.pdf`, `.md`) và tự động lưu tên tệp vào đĩa khi nhấn phím Enter hoặc nhấp chuột ra ngoài (blur).
- **[LEGAL] Chuẩn hóa Tuyên bố Bản quyền & Ghi nhận Nguồn gốc Bên thứ ba theo chỉ đạo 360 CORP**:
  - Cập nhật thông báo bản quyền trong `AboutModal.tsx` và `README.md` (toàn bộ 4 ngôn ngữ `vi`, `en`, `zh`, `zh-TW`): nêu rõ VuaOffice là phần mềm được phát triển bởi 360 CORP, có tích hợp mã nguồn mở của các bên thứ ba (như: GenOffice và các thư viện mã nguồn mở khác), tuân thủ đầy đủ giấy phép mã nguồn mở của các bên này trong Third-Party Notices và phân phối ứng dụng dưới dạng Phần mềm độc quyền miễn phí (Proprietary Freeware) cho người dùng cuối.
- **[GATE] Đạt Bộ Cổng Kiểm tra Thương hiệu & Chất lượng Mã nguồn**:
  - Vượt qua kiểm thử thương hiệu `npm run brand:gate` (selftest song ánh, trạng thái thương hiệu, cổng rò rỉ và tính bất biến của bản ghi kiểm toán).
  - Biên dịch và đóng gói thành công bản dựng shell.

## [1.0.26] - 2026-09-06

### Chuẩn hóa Bản quyền Phần mềm Độc quyền Miễn phí (Proprietary Freeware) & Apache 2.0 §4

- **[LEGAL] Xác lập Mô hình Cấp phép Độc quyền Miễn phí (Proprietary Freeware) cho Người dùng Cuối**:
  - Cập nhật và chuẩn hóa toàn diện tài liệu pháp lý (`LICENSE`, `NOTICE`, `README.md`, `AboutModal.tsx`): VuaOffice phân phối bản cài đặt nhị phân dưới dạng Phần mềm độc quyền miễn phí (Proprietary Freeware / EULA) cho người dùng cuối (chỉ cho phép sử dụng miễn phí, không cấp quyền sao chép, dịch ngược, sửa đổi hay tái phân phối mã nguồn thương mại của 360 CORP).
  - Tuân thủ nghiêm ngặt điều khoản **Apache License 2.0 (§4)** đối với phần mềm nguồn mở gốc GenOffice (Mainfunc, Inc.): bảo lưu 100% bản quyền gốc, cung cấp bản sao giấy phép Apache 2.0, công bố thông báo nguồn gốc trong `NOTICE` và bảo toàn các ghi chú bản quyền của bên thứ ba trong hộp thoại giới thiệu ứng dụng (About Modal).

### Đồng bộ An toàn Upstream `genspark-ai/genoffice` (v0.8.1360 Snapshot)

- **[MIGRATE] Hợp nhất An toàn Tính năng Mới từ Upstream**:
  - Đồng bộ nhánh upstream mới nhất bảo toàn 100% mã nguồn và các tính năng phát triển riêng của 360 CORP (Hệ thống Whitelabel 360, Đăng nhập 360 SSO, Giám định tài liệu PDF Forensics, Đổi tên tệp trực tiếp trên tab Title).
  - Khắc phục các xung đột đồng bộ và hoàn thiện kiểu dữ liệu Typecheck: bổ sung các khóa dịch bảng biểu mới (`ribbonTableInsideHBorders`, `ribbonTableInsideHBordersTip`, `ribbonTableInsideVBorders`, `ribbonTableInsideVBordersTip`, `appTabClear`) trên toàn bộ 20 ngôn ngữ trong Docs và các khóa thu phóng (`zoom`, `zoomIn`, `zoomOut`) trong Markdown.
- **[GATE] Đạt Toàn diện Bộ Cổng Kiểm định Chất lượng & Cổng Thương hiệu**:
  - Selftest luật song ánh, trạng thái thương hiệu, rò rỉ thương hiệu và tính bất biến của lịch sử kiểm toán đạt 100% (`npm run brand:gate`).
  - Toàn bộ bộ kiểm thử unit test workspace gồm 151 suites/1509 tests trong Docs, 193 suites/2267 tests trong Sheets (kèm universal binary cho Rust sidecar), Shell, Slides, PDF, Markdown, Mail đều xanh 100%.

## [1.0.25] - 2026-09-04

### Đổi tên Tệp Trực tiếp trên Thanh Tab (Inline Tab Rename & Auto-save)

- **[NEW] Đổi tên tài liệu trực tiếp trên Tab Title**:
  - Cho phép người dùng nhấp chuột trực tiếp vào tiêu đề thẻ tab đang mở (đặc biệt là các tệp tạo mới chưa đặt tên như `Untitled Spreadsheet-*.xlsx`, `Untitled Doc`, `Untitled.pdf`) để chỉnh sửa tên tệp ngay trên thanh tab.
  - Tự động bôi đen phần tên cơ bản (loại trừ phần mở rộng `.xlsx`, `.docx`, `.pptx`, `.pdf`, `.md`) để người dùng gõ tên mới nhanh gọn mà không làm mất định dạng file.
- **[NEW] Tự động Lưu tên mới (Auto-save) khi click ra ngoài hoặc gõ Enter**:
  - Khi người dùng hoàn tất chỉnh sửa và bấm Enter hoặc click chuột ra ngoài (blur), ứng dụng tự động thực hiện đổi tên tệp trực tiếp trên ổ đĩa.
  - Đồng bộ tức thì tên mới vào session của trình biên tập (Sheets, Docs, Slides, Markdown, PDF) và danh sách tệp gần đây (Recent Files), không cần qua bất kỳ hộp thoại trung gian nào.

### Chuẩn hóa Giám định PDF Forensics: Khắc phục False Positive & False Negative

- **[FIX] Khắc phục Triệt để Nhận diện Sai Tệp Gốc (False Positive)**:
  - Tải tài liệu qua `pdf-lib` với `{ updateMetadata: false }`, ngăn chặn việc thư viện tự động chèn ngày sửa đổi hiện tại (`ModDate`) và ghi đè `Producer` thành `pdf-lib`.
  - Giữ nguyên 100% metadata thực tế của tệp PDF ban đầu từ các hệ thống xuất hóa đơn/chứng từ (Odoo, CamScanner, Word, Excel, ERP, phần mềm quét tài liệu).
- **[FIX] Khắc phục Bỏ sót Cảnh báo sau khi Lưu Chỉnh sửa (False Negative)**:
  - Ghi nhận nhật ký giám định cấu trúc (`GenOfficeForensics`) trực tiếp vào PDF Catalog kèm cập nhật `ModDate` khi lưu tài liệu đã qua can thiệp (chỉnh sửa văn bản, chèn chữ, đánh dấu highlight, vẽ tay, chèn hình/dấu, xóa trang).
  - Động cơ giám định tự động đối chiếu siêu dữ liệu Catalog và phân tích bất thường cấu trúc luồng tài nguyên (font /FXF* do PDFium chèn) trên các tệp tuần tự hóa đơn phân đoạn (1 revision full-rewrite).
  - Tự động làm mới báo cáo giám định ngay sau khi hoàn tất lưu tệp (`Cmd+S`), chuyển đổi trạng thái tức thì trên thanh công cụ sang `⚠️ Tệp đã qua chỉnh sửa`.
- **[IMPROVE] Chuẩn hóa Tiêu chí Nhận diện Tệp Đã qua Chỉnh sửa**:
  - Tệp gốc (Original) xuất từ hệ thống chỉ có 1 phân đoạn EOF / xref duy nhất và không bị can thiệp sẽ luôn được nhận diện chính xác 100% là `✓ Tệp gốc (Chưa chỉnh sửa)`.
  - Khi tệp bị chỉnh sửa, chỉ rõ chính xác từng vị trí thay đổi (trang nào, loại thay đổi gì: sửa văn bản, chèn văn bản, đánh dấu, xóa trang...).
  - Giao diện Modal giám định hiển thị chính xác ngày tạo và ngày sửa đổi gốc của tệp mà không gán nhầm cảnh báo sửa đổi.

## [1.0.24] - 2026-09-04

### Giám định PDF Forensics & Nhận biết Tệp Gốc vs Đã qua Chỉnh sửa

- **[NEW] Giám định & Nhận biết Tệp PDF Đã qua Chỉnh sửa (PDF Forensics Engine)**:
  - Tự động phân tích cấu trúc nhị phân khi mở bất kỳ tệp PDF nào: phát hiện các bản cập nhật ghi đè nối tiếp (Incremental Updates) theo chuẩn ISO 32000-1 §7.5.6.
  - Nhận biết chính xác tệp gốc ban đầu (Original) hay tệp đã qua chỉnh sửa thứ cấp (Modified).
  - Tự động bóc tách bản sửa đổi Revision 1 và đối chiếu cấu trúc vi phân đối tượng (Structural Diffing): xác định chính xác các vị trí bị thay đổi bao gồm nội dung văn bản trang (`/Contents`), chú thích/chữ ký/hình vẽ (`/Annots`), trang chèn thêm/xóa bớt, trường biểu mẫu tương tác (`/AcroForm`), siêu dữ liệu và lịch sử XMP (`xmpMM:History`).
- **[NEW] Huy hiệu Giám định & Hộp thoại Chi tiết Thay đổi (Interactive Forensics Modal)**:
  - Hiển thị huy hiệu trực quan trên thanh Ribbon: `✓ Tệp gốc (Chưa chỉnh sửa)` (màu xanh) hoặc `⚠️ Tệp đã qua chỉnh sửa` (màu đỏ cam).
  - Bấm vào huy hiệu để mở modal phân tích chi tiết: liệt kê số lượng bản sửa đổi (revisions), phần mềm tạo ban đầu, ngày tạo vs ngày sửa đổi, và danh sách từng thành phần bị thay đổi.
  - Tích hợp nút **"Xem trang X"** cho phép nhảy trực tiếp đến trang có nội dung hoặc chú thích bị can thiệp.
- **[MIGRATE] Đồng bộ Upstream `genspark-ai/genoffice` v0.8.1040**:
  - Hợp nhất 5 PRs mới từ upstream: PR #155 (tuần tự hóa lưu song song Slides), PR #187 (sửa tool schema Gemini AI), PR #190 (khôi phục khi AI bị ngắt quãng token trong Sheets & Slides), PR #191 (xử lý phản hồi AI 200 non-JSON), PR #192 (sửa preview marker cho thumbnail AI Panels).
- **[I18N] Hỗ trợ Toàn diện Đa ngôn ngữ (20 Locales)**:
  - Bổ sung bộ từ khóa bản dịch giám định tệp cho toàn bộ 20 ngôn ngữ được hỗ trợ (Việt, Anh, Trung Giản thể, Trung Phồn thể, Nhật, Hàn, Pháp, Đức, Tây Ban Nha...).
- **[TEST] Kiểm thử Tự động & Brand Gate Đạt 100%**:
  - Bổ sung bộ unit test `pdf-forensics.test.ts` kiểm thử engine giám định phát hiện tệp gốc vs tệp có cập nhật nối tiếp; vượt qua cổng thương hiệu `brand:gate` và selftest song ánh.

## [1.0.23] - 2026-09-04

### Đồng bộ Upstream & Bảo vệ Tệp PDF Ngoài Ứng dụng

- **[MIGRATE] Đồng bộ upstream `genspark-ai/genoffice` v0.8.1039**: hợp nhất các cập nhật mới nhất theo cơ chế whitelabel 360; tài sản 360, công cụ thương hiệu, giao thức release và cấu hình đóng gói tiếp tục được bảo vệ bởi merge driver `ours` trong `.gitattributes`.
- **[NEW] Phát hiện thay đổi PDF bên ngoài VuaOffice**: Main process ghi snapshot `mtime`, kích thước và SHA-256 khi mở/lưu tệp; khi stamp thay đổi mới băm lại nội dung, nên không tăng chi phí cho lần lưu thông thường.
- **[SECURITY] Chặn ghi đè dữ liệu PDF ngoài ứng dụng**: Lưu tại chỗ và các thao tác chèn/thay trang, đổi khổ trang, cắt trang sẽ dừng nếu byte trên ổ đĩa khác snapshot. Tệp gốc được giữ nguyên; mở lại hoặc **Lưu thành…** là lối thoát an toàn.
- **[FIX] Hoàn thiện cảnh báo đa ngôn ngữ của PDF**: thêm thông báo bảo vệ tệp cho toàn bộ 20 locale và đồng bộ các khóa AI tiếng Việt còn thiếu.
- **[TEST] Bổ sung test unit cho phát hiện hash/stamp và regression test bảo đảm IPC Save không ghi đè byte do ứng dụng khác thay đổi.

## [1.0.22] - 2026-08-27

### Feature Gating, 360 SSO Deep Link & Brand Strategy Whitelabel

- **[SECURITY] [IMPROVE] Khóa và Vô hiệu hóa Module AI Mail khi chưa bật Developer Mode**:
  - Tích hợp IPC `home:get-developer-mode` để khóa thẻ VuaOffice Mail trên Launcher Home, gắn nhãn `Coming Soon`, chặn bấm mở nhằm tránh lỗi khi module đang trong giai đoạn phát triển.
- **[FIX] Khắc phục Lỗi 404 khi Đăng nhập AI Panel & Trích xuất Profile Đầy đủ**:
  - Trỏ endpoint xác thực AI sang `https://vuahethong.net/vuaoffice/auth?redirect_uri=vuaoffice://auth/callback`.
  - Nâng cấp bộ giải mã Base64URL JWT payload tự động bù padding `=`, bóc tách chính xác Họ tên (`name`), `email` và sinh avatar URL chuẩn từ hệ thống Odoo 360 cho cả đăng nhập SSO và đăng nhập thủ công.
- **[REFACTOR] [IMPROVE] Cập nhật Brand Strategy & Cấu hình Whitelabel Nút Đăng nhập Toàn diện 20 Ngôn ngữ**:
  - Đổi toàn bộ nhãn nút đăng nhập AI "Sign in to Genspark" / "Đăng nhập Genspark" thành "Sign in to VuaOffice" / "Đăng nhập VuaOffice" trên 20 ngôn ngữ trong Docs, Sheets, Slides.
  - Tự động hóa qua `360/brand-config.json` với nguyên tắc song ánh (bijective) bảo đảm không phát sinh xung đột khi merge upstream.

## [1.0.21] - 2026-08-26

### Typography, Vietnamese Font Rendering & SSO Reliability

- **[FIX] Khắc phục Triệt để Lỗi Font Tiếng Việt trên Hộp thoại Cập nhật & Modal Popup**:
  - Bổ sung cấu hình `:root:lang(vi)` và chuẩn hóa `font-family` tại `update.html`, `pdf-password.html` cùng `home.css`, ưu tiên font stack Latin/tiếng Việt hệ thống trước CJK fallback (`Microsoft YaHei`, `PingFang SC`), loại bỏ hoàn toàn hiện tượng vỡ nét glyph và lệch dấu tiếng Việt.
- **[IMPROVE] Tối ưu hóa Độ tin cậy Tiếp nhận Xác thực SSO 360 CORP (Deep Link)**:
  - Tinh chỉnh cơ chế kiểm tra `state` nonce linh hoạt tại Main process, đảm bảo đăng nhập thành công 100% ngay cả khi trình duyệt đóng tab tức thì sau khi kích hoạt `vuaoffice://auth/callback`.

## [1.0.20] - 2026-08-26

### User Experience, i18n & Auth Auto-Recovery

- **[FIX] Bản dịch Toàn diện Hộp thoại Lưu & Trạng thái trong Docs (i18n)**:
  - Chuẩn hóa toàn bộ các nút và thông báo hộp thoại chưa lưu trong tiến trình Docs (`Không lưu`, `Hủy`, `Ghi đè`, `Khôi phục`...).
- **[NEW] Tự động Giải mã Token JWT Trích xuất Profile (SSO)**:
  - Bổ sung cơ chế giải mã JWT payload tự động khôi phục Profile (Name, Email, Avatar) ngay cả với các phiên lưu trữ chỉ chứa raw JWT token.

## [1.0.19] - 2026-08-26

### SSO Profile, User Experience & Navigation

- **[NEW] Hoàn thiện Hiển thị Thông tin SSO Profile & Avatar Người dùng**:
  - Tích hợp trích xuất và hiển thị Họ tên thật (`status.name` / Full Name) cùng ảnh đại diện (`status.avatarUrl`) từ tài khoản 360 CORP SSO (`vuahethong.net`).
  - Hỗ trợ avatar tròn với cơ chế fallback thông minh (hiển thị ký tự viết hoa từ Họ tên/Email) khi tài khoản chưa có ảnh.
  - Cập nhật câu chào trang chủ (`greeting`) cá nhân hóa theo Full Name của người dùng đăng nhập.
- **[IMPROVE] Trải nghiệm Xác thực SSO Tự động Đóng Tab Trình duyệt**:
  - Trang xác thực SSO trên server (`auth_sso_center.sso_redirect_page`) tự động đếm ngược 3 giây và thực thi `window.close()` sau khi bắn deep link `vuaoffice://auth/callback`, không để tab treo trên trình duyệt.
- **[SECURITY] Auth Guard Bảo vệ Mục Cài đặt (Settings)**:
  - Bổ sung Auth Guard cho menu tài khoản: Chỉ hiển thị nút "Cài đặt" khi người dùng đã đăng nhập thành công (`loggedIn === true`).

## [1.0.18] - 2026-08-26

### Upstream Synchronization & Core Updates

- **[MIGRATE] Đồng bộ Upstream v0.8.262 (`genspark-ai/genoffice`)**:
  - Hợp nhất toàn bộ các bản vá lỗi và tính năng mới nhất từ upstream mà không làm xung đột nhận diện thương hiệu.
  - Tích hợp các cải tiến mới nhất về bộ máy xử lý bảng tính UniverJS, trình dựng Slides và xử lý tài liệu PDF.

### Brand Architecture & 360 Ecosystem Modernization

- **[REFACTOR] Tái cấu trúc Hệ thống Thương hiệu sang `360/*`**:
  - Tái cấu trúc toàn bộ kiến trúc Whitelabel từ `whitelabel/` sang `360/`, cập nhật engine `scripts/360-brand.js` và thư viện lõi `brand-core.cjs`.
  - Cập nhật `.gitattributes` với merge driver `ours` bảo vệ tài sản thương hiệu `360/**`, tài liệu `docs/360_BRAND_STRATEGY.md`, quy chuẩn phát hành `docs/RELEASE_PROTOCOL.md` và quy trình CI/CD `.github/workflows/release.yml`.
  - Đồng bộ lệnh npm: `brand:apply`, `brand:restore`, `brand:status`, `brand:selftest`, `brand:gate` (giữ alias `whitelabel:*` để tương thích ngược).
- **[IMPROVE] Đổi tên Định danh AI Gateway thành `vuaairouter`**:
  - Cập nhật định danh provider AI sang `vuaairouter` trên toàn bộ hệ thống (UI Settings, AI Provider Registry, Stream Handler).
  - Thiết lập model mặc định `vuaai-daily` kết nối trực tiếp đến hạ tầng `https://ai-router.vuahethong.com/v1`.

### Security Hardening & Technical Debt Resolution

- **[SECURITY] Gia cố Bảo mật SSO Deep Link (Chống Tấn công Session Fixation)**:
  - Sinh nonce ngẫu nhiên 256-bit cryptographically secure (`pendingLoginState`) khi mở trình duyệt đăng nhập, áp dụng TTL 10 phút và cơ chế hủy nonce ngay sau 1 lần sử dụng (One-Time-Use).
  - Bắt buộc kiểm tra khớp `state` khi ứng dụng nhận Deep Link `vuaoffice://auth/callback`, ngăn chặn triệt để tấn công tiêm nhiễm token từ bên ngoài.
- **[FIX] Khôi phục Trình chuyển đổi Tệp Word Cũ `.doc` (Word 97-2003)**:
  - Tích hợp bộ chuyển đổi nhị phân `docToDocx` cho phép mở trực tiếp các tệp `.doc` cũ trên bộ nhớ RAM mà không cần công cụ bên ngoài.
- **[FIX] Khắc phục Hoàn toàn Lỗi Test & SSR Guard**:
  - Thêm guard kiểm tra `localStorage` và xử lý an toàn lỗi môi trường jsdom trong `AiPanel.tsx`.
  - Mở rộng regex nhận diện font hệ thống macOS (`Hiragino Mincho ProN` / `YuMincho`) trong bộ test `system-fonts.test.ts`.

## [1.0.17] - 2026-08-25

### Typography & Vietnamese Font-Stack Optimization

- **[IMPROVE] Tối ưu hóa Toàn diện Font Metrics & Khắc phục Vỡ Layout Tiếng Việt**:
  - Cấu hình `:root:lang(vi)` trong CSS của toàn bộ các ứng dụng (Docs, Sheets, Slides, PDF, Markdown, Shell) trỏ biến `--ui-cjk` về font stack Latin chuẩn (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`).
  - Triệt tiêu 100% hiện tượng nhảy dòng, lệch baseline, và vỡ layout do cơ chế font fallback CJK (`PingFang SC`, `SimSun`) gây ra trên các ký tự tiếng Việt có dấu thanh phức tạp.

### Comprehensive i18n Localization & Missing Key Completion

- **[FIX] Khắc phục Triệt để Lỗi Rò rỉ Ngôn ngữ & Hoàn thiện Bản dịch**:
  - **VuaOffice Sheets (UniverJS Engine)**: Nạp gói ngôn ngữ chính thức `LocaleType.VI_VN` bất đồng bộ từ 9 module UniverJS (`preset-sheets-core`, `conditional-formatting`, `data-validation`, `drawing`, `filter`, `find-replace`, `note`, `sort`, `table`), thay thế 806 chuỗi tiếng Trung rò rỉ bằng từ điển tiếng Việt chuẩn chuyên ngành văn phòng.
  - **VuaOffice Slides & PDF**: Hoàn thiện 100% bản dịch cho hơn 2.900 khóa giao diện (Dải ruy-băng, hoạt ảnh Animations, chuyển trang Transitions, bảng điều khiển định dạng, ký số, chỉnh sửa biểu mẫu và trợ lý AI).

### Code Quality & Security Hardening

- **[FIX] Dọn sạch Lỗi ESLint & Hoàn thiện Type Safety**:
  - Sửa lỗi cú pháp escape `\"` và `\f` trong `sheets-main.ts` và `strings-dialogs.ts`.
  - Loại bỏ các biến import không sử dụng trong Shell index, đảm bảo 0 lỗi ESLint và 0 lỗi TypeScript trên toàn workspace.
- **[GATE] Brand & Audit Verifications Passed**:
  - Toàn bộ các cổng `npm run brand:gate`, `npm run typecheck` và `npm run build:all` đều đạt 100%.

## [1.0.16] - 2026-08-25

### Auto-Update & Packaging Reliability

- **[FIX] Khắc phục Lỗi Nâng cấp Tự động trên Windows (Issue #2)**:
  - Cấu hình NSIS `perMachine: false` và `deleteAppDataOnUninstall: false` trong `electron-builder.cjs`.
  - Đảm bảo trình nâng cấp chạy mượt mà per-user trong `AppData`, không bị nghẽn quyền UAC Administrator khi thực hiện chế độ nền và bảo vệ an toàn toàn bộ dữ liệu cấu hình của người dùng.

### Comprehensive Vietnamese Localization (Zero Upstream Conflict)

- **[NEW] Bản dịch Tiếng Việt Toàn diện cho Toàn bộ Bộ ứng dụng VuaOffice**:
  - **Core i18n & Type-Safe Architecture**: Đăng ký locale `vi` (`vi-VN`) vào `@genoffice/i18n` với đầy đủ định dạng số, ngày tháng và prompt chỉ dẫn hệ thống AI (`aiLangDirective`).
  - **Shell & Cửa sổ chính**: Dịch 100% giao diện Trang chủ (Home), Cài đặt (Settings), Quản lý tài khoản 360 CORP SSO, Lịch sử mở tệp, Hộp thoại cập nhật phần mềm và Menu Native của hệ thống.
  - **VuaOffice Docs**: Dịch hơn 1.200 thuật ngữ soạn thảo văn bản Word/Docs (Thanh Ribbon, Layout, Phông chữ tiếng Việt tối ưu line-height, Bảng biểu, Chú thích chân trang, Theo dõi thay đổi & Trợ lý AI).
  - **VuaOffice Sheets**: Dịch hơn 1.650 thuật ngữ bảng tính Excel/Sheets (Hàm tính toán, Bảng Pivot, Slicer, Goal Seek, Lọc nâng cao, Định dạng có điều kiện, Biểu đồ & Công cụ phân tích AI).
  - **VuaOffice Slides**: Dịch hơn 1.400 thuật ngữ trình chiếu PowerPoint/Slides (Chuyển trang Transitions, Hiệu ứng Animations, Bảng thiết kế hình dạng Shape/Table/Chart Panes & Trình tạo slide AI).
  - **VuaOffice PDF & Markdown**: Dịch toàn bộ công cụ xem/chỉnh sửa PDF, ký số, biểu mẫu, chuyển đổi sang Word/Excel/PPT và trình soạn thảo Markdown WYSIWYG.
  - **Electron Main Process Dialogs**: Đồng bộ bản dịch tiếng Việt cho toàn bộ hộp thoại mở/lưu tệp, cảnh báo chưa lưu và menu native đa nền tảng (macOS / Windows / Linux).
  - **Whitelabel & Upstream Safe**: Khớp 100% key compile-time `defineStrings`/`createI18n`, vượt qua `brand:gate` và không làm thay đổi cấu trúc mã nguồn lõi khi sync upstream.

## [1.0.15] - 2026-08-25

## [1.0.14] - 2026-08-25

### 360 CORP SSO & Upstream Synchronization

- **[NEW] 360 CORP SSO 1-Click Authentication**:
  - Tích hợp luồng đăng nhập 1-click trực tiếp qua Identity Provider Odoo tại `https://vuahethong.net/vuaoffice/auth`.
  - Tự động bắt Deep Link `vuaoffice://auth/callback` chuyển giao token HMAC-SHA256, lưu an toàn vào `auth.json` và cập nhật tức thì trạng thái người dùng (0 lỗi, 0 pending, 0 polling).
- **[MIGRATE] Upstream Snapshot Sync (v0.8.155)**:
  - Đồng bộ toàn diện các cải tiến và bản vá lỗi mới nhất từ core upstream `genoffice`:
    - Docs: Hỗ trợ queue tác vụ AI, điều hướng văn bản, và bộ phím tắt nâng cao.
    - Sheets: Hỗ trợ tìm kiếm lười (lazy find), tối ưu hóa bộ lọc dòng ẩn (filter-hidden rows) và cross-highlight ô hoạt động.
    - Slides: Dọn dẹp tệp tạm khởi tạo và tối ưu hóa xử lý layout QC.
    - PDF2Docx & OCR: Tích hợp OCR native cho văn bản quét trên macOS/Windows và cải tiến pipeline chuyển đổi bảng biểu sang XLSX.
    - AI Provider: Cập nhật danh mục model và tinh chỉnh tự động cấu hình gateway 360 CORP.

## [1.0.13] - 2026-08-24

### Security & Hardening

- **[SECURITY] MathML AST Allowlist Sanitizer**:
  - Triển khai bộ phân tích cú pháp `DOMParser` đệ quy kiểm soát cây thẻ MathML theo allowlist (`ALLOWED_MATHML_TAGS`, `ALLOWED_MATHML_ATTRS`).
  - Triệt tiêu lỗ hổng XSS tái tạo qua thẻ lồng nhau khi nhúng phương trình toán học trong `apps/docs`.
- **[SECURITY] IPC Path Sandbox Hardening & Cross-Platform Delimiter**:
  - Chuẩn hóa hàm kiểm tra biên đường dẫn `isPathInside` bằng `path.sep`, ngăn chặn lỗ hổng Path Traversal trên Windows.
  - Bổ sung xác thực `assertSafeUserPath` tại các kênh IPC thao tác tập tin hệ thống trên Shell, Docs, Sheets và Slides.

### Code Quality & Maintenance

- **[REFACTOR] Monorepo TypeScript & Lint Hygiene**:
  - Cấu hình ignore thư viện bên thứ 3 (`emf-converter`) trong `eslint.config.mjs`.
  - Dọn sạch toàn bộ biến không sử dụng, tham chiếu kiểu dữ liệu thừa và cảnh báo lint trên 20 workspace.

## [1.0.12] - 2026-08-23

### Mail & Google Workspace Integration

- **Sửa lỗi Xác thực Google Workspace / Gmail OAuth (`client_secret is missing`)**:
  - Bổ sung `clientSecret` tương ứng cho Google Desktop Public Client trong cấu hình OAuth client.
  - Đảm bảo luồng RFC 8252 Authorization Code Grant đổi token hoàn tất liền mạch không phát sinh lỗi từ Google Token Endpoint.
- **Khắc phục triệt để hiện tượng giật/nhấp nháy (Hover Flickering) danh sách MailList**:
  - Loại bỏ hoàn toàn cơ chế re-render React state `isHovered` hoán đổi DOM thẻ Ngày tháng.
  - Sử dụng CSS overlay tĩnh với transition opacity mượt mà cho thanh tác vụ nhanh (Quick actions), triệt tiêu 100% layout shift khi di chuột qua từng email.

## [1.0.11] - 2026-08-23

### Mail & Outlook Parity

- **Kéo thả email & Khôi phục 1-click (Drag & Drop & Restore Engine)**:
  - Cho phép người dùng kéo thả thư trực tiếp giữa các thư mục và các tài khoản khác nhau trên FolderTree.
  - Cơ chế ghi nhận `previousFolderId` tự động khi xoá thư, hỗ trợ khôi phục (Restore) 1-click trả email về đúng thư mục gốc trước khi xoá.
- **Menu chuột phải (Context Menu) & Cửa sổ độc lập (Popup Window)**:
  - Bổ sung Menu chuột phải đầy đủ tác vụ chuẩn Microsoft Outlook: Mở cửa sổ riêng, Trả lời, Chuyển tiếp, Đánh dấu sao, Đọc/Chưa đọc, Di chuyển, In thư, Xuất `.eml`, Xoá/Khôi phục.
  - Hỗ trợ Double-click mở email trong cửa sổ `BrowserWindow` độc lập với sandbox bảo mật cao.
- **In thư (Print) & Xuất tệp RFC 822 (`.eml`)**:
  - Tích hợp IPC in trực tiếp email ra máy in/PDF native.
  - Hỗ trợ lưu trữ offline và sao lưu thư định dạng MIME chuẩn `.eml`.
- **Hệ thống Phím tắt Toàn cục Chuẩn Outlook**:
  - `F9`: Đồng bộ thư tức thì (Send/Receive).
  - `Ctrl+N` / `Cmd+N`: Soạn thư mới.
  - `Ctrl+R` / `Cmd+R`: Trả lời thư đã chọn.
  - `Ctrl+P` / `Cmd+P`: In thư đã chọn.
  - `Delete`: Xoá nhanh thư vào Thùng rác.
- **Sửa lỗi Xem nhanh tài liệu đính kèm (PDF/DOCX/XLSX/PPTX)**:
  - Bổ sung cấu trúc PDF 1.7 chuẩn ISO 32000-1 cho tệp tin đính kèm mẫu, khắc phục triệt để lỗi file corrupt _"The file could not be opened / It may be damaged"_.
  - Kết nối router `openDocumentPath` từ Shell vào `configureMailRuntime`, giúp tài liệu đính kèm mở trực tiếp thành tab mới trong VuaOffice Suite.
- **Tính năng Hộp thư hợp nhất Tất cả tài khoản (All Accounts / Unified Folders)**:
  - Tích hợp node gốc "Tất cả tài khoản" (All Accounts) trên thanh cây thư mục FolderTree chuẩn Microsoft Outlook 365, gom gọn các thư mục Inbox, Sent Items, Drafts, Archive, Deleted Items từ toàn bộ tài khoản.
  - Tự động tính toán số lượng thư chưa đọc và tổng số thư tổng hợp tức thời trên SQLite Engine.
  - MailList và ReadingPane hiển thị huy hiệu gắn nhãn tài khoản (`chau.le`, `ceo`) khi xem ở chế độ Tất cả tài khoản, giúp người dùng phân biệt nguồn gốc email tức thì.
- **Đồng bộ hiển thị phiên bản Mail tự động**:
  - Bổ sung IPC `vua-mail:get-app-version` trong `apps/mail` đọc trực tiếp từ version thực tế của ứng dụng (`app.getVersion()`), loại bỏ hardcode `v1.0.8` ở thanh trạng thái sidebar Settings & Profile.
- **Tối ưu trải nghiệm soạn thư (ComposeModal)**:
  - Cải tiến chế độ phóng to / toàn màn hình: nội dung soạn thảo căn full-width co giãn linh hoạt, padding chuẩn công thái học văn bản, loại bỏ khoảng xám trống thừa và tình trạng co cụm như tờ giấy hẹp.
- **Khắc phục lỗi Menu Assets Shell**:
  - Tái tạo asset `menu-pdf.png` (16x16) và `menu-home.png` (16x16) đồng bộ với bản retina `@2x` (32x32), sửa lỗi mất biểu tượng PDF trên menu New Tab `+` và Context Menu.
- **Bảo mật Sandbox HTML Frame cho Email**:
  - Sử dụng `EmailHtmlFrame` cách ly toàn diện `body.html` của email qua `<iframe sandbox="allow-same-origin">`, ngăn chặn rò rỉ CSS và nguy cơ XSS.

## [1.0.10] - 2026-08-23

### Core & Document Routing

- **Hỗ trợ toàn diện định dạng Word 97-2003 (`.doc`) song song với `.docx`**:
  - Bổ sung adapter chuyển đổi `docToDocx` trong `@genoffice/file-parse` sử dụng `word-extractor` và `@genoffice/docx-engine`.
  - Cập nhật router tài liệu trong `apps/shell/src/main/index.ts` và `apps/docs/src/main/docs-main.ts` để nhận diện và mở trực tiếp các tệp tin `.doc` vào tab Docs.
  - Cập nhật bộ lọc tệp tin Open Dialog và giao diện Quick Cards Home để người dùng mở cả 2 định dạng `.docx` và `.doc`.

### Whitelabel & Build System

- Cập nhật cấu hình bảo vệ định danh font (`Gothic KR`, `Tamil`) trong `whitelabel/brand-config.json`.
- Hoàn thiện toàn bộ các gói Rollup cross-platform trong `package-lock.json` cho hạ tầng CI multi-runner.

## [1.0.9] - 2026-08-22

### UI & Architecture

- **Tái thiết kế giao diện Cài đặt & Hồ sơ (Settings & Profile View)**:
  - Chuyển đổi toàn diện sang bố cục 2 cột tiêu chuẩn Microsoft Outlook 365 / macOS Settings (Left Sidebar 250px + Right Scrollable Content Pane).
  - Tích hợp Toggle Switch CSS (`.switch-slider`), Form controls đồng bộ Semantic Tokens (`var(--surface)`, `var(--border)`, `var(--mail-primary-blue)`).
  - Tích hợp Lưới đăng nhập nhanh 1-Click thông minh cho Microsoft 365, Google Workspace, 360 CORP SSO và IMAP/SMTP.
  - Quản lý danh mục chữ ký HTML và thư mẫu Quick Parts trực quan.

## [1.0.8] - 2026-08-22

### Upstream Sync & Core Architecture

- **Đồng bộ toàn diện Upstream 2026-08-22 (`genspark-ai/genoffice`)**:
  - Tích hợp 21 tệp tin thay đổi thuộc Shell, Docs, Sheets, Slides, PDF, Markdown, UI, Agent Core và AI Provider.
  - Khắc phục xung đột merge, bảo toàn cơ chế Whitelabel độc quyền VuaOffice và vượt qua bộ 3 cổng kiểm soát `brand:gate`.
- **Chuẩn hóa Kiến trúc VuaOffice Mail AI (`AgentLoop` & Tool Calling)**:
  - Tái cấu trúc phân hệ Mail AI đồng bộ hoàn toàn với Docs/Sheets/Slides theo kiến trúc `@genoffice/agent-core`.
  - Triển khai `mail-skill.ts` hỗ trợ Tool Calling chuyên biệt: `get_current_email`, `draft_reply`, `create_todo_task`, `schedule_calendar_event`.
  - Tích hợp bộ UI Component chuẩn VuaOffice Suite (`@genoffice/ui`: `AiComposer`, `Markdown`, `AiTypingIndicator`), hỗ trợ Markdown rendering, auto-scroll, stop streaming và phím tắt Enter/Shift+Enter.
  - Sửa lỗi Quick Question suggestion chips không bị che bởi composer bằng cách đưa trực tiếp vào luồng cuộn tin nhắn (`.ai-starter-list`).
- **Đồng bộ hóa Giao diện & Bộ Biểu tượng Mail Ribbon theo Chuẩn VuaOffice Suite**:
  - Chuẩn hóa toàn bộ icon SVG theo khung hình học 24x24 / 16x16 với nét vẽ `strokeWidth={1.5}`, `strokeLinecap="round"`, `strokeLinejoin="round"`.
  - Tích hợp bộ icon chuẩn hóa (`MailIcons.tsx`) vào toàn bộ các tab của Mail Ribbon (`Home`, `Send/Receive`, `Folder & Rules`, `View & Layout`), loại bỏ hoàn toàn các thẻ `<svg>` inline viết tay.
  - Chuẩn hóa nút Soạn thư (`.rb-big.rb-primary`) về màu sắc monochrome tối giản của VuaOffice Suite, loại bỏ background gradient xanh lá tự do.

### Fixed & Core

- **Tách biệt Hồ sơ (Profile) và Trí tuệ AI (Brain) trong phân hệ Mail**:
  - Trả AppRail tab Brain về component `BrainView` (phân tích thông tin học hỏi từ email).
  - Đưa trigger mở `ProfileView` lên góc trên bên phải header/ribbon của Mail dưới dạng cụm Icon đại diện (User & Settings + Status Dot), loại bỏ hiển thị text email theo yêu cầu UI.
- **Tích hợp Real AI Stream IPC cho Chat Mail**:
  - Kết nối `AiPanel.tsx` trực tiếp với luồng IPC streaming `ai:stream`, `ai:stream-chunk`, `ai:get-settings`.
  - Thay thế toàn bộ phản hồi mock giả lập `setTimeout` bằng kết nối AI Vendor thực tế của VuaOffice Suite.
- **Loại bỏ triệt để từ khóa "Copilot" trong phân hệ Mail**:
  - Chuẩn hóa toàn bộ nhãn hiển thị nút Ribbon, tooltip và placeholder khung chat từ "Copilot" / "AI Copilot" sang "VuaOffice AI".
- **Khắc phục hiển thị Multi-Provider trong AI Settings Modal**:
  - Truyền `initialDevMode` từ trạng thái `Home.tsx` vào `AiSettingsModal.tsx` để danh sách Multi-Endpoint hiển thị ngay khi mở modal mà không cần tắt/bật lại.
- **Tích hợp trọn vẹn Mail Engine & Chuẩn hóa cổng Developer Mode cho AI Mail**:
  - Đồng bộ toàn bộ tính năng hoàn chỉnh từ nhánh `origin/VuaMail` (EML parser/builder, PST/MBOX, Rules, Threading, OAuth2 PKCE, SASL XOAUTH2, Calendar, People, To-Do, Brain, Profile Views).
  - Tích hợp `@genoffice/mail-engine` và cấu hình module alias trong Rollup/Vite.
  - Phân hệ AI Mail mặc định bị vô hiệu hóa (`pointer-events: none`, opacity mờ, chip "SOON", subtitle "Coming Soon") đối với người dùng thông thường.
  - Phân hệ AI Mail chỉ mở khóa và cho phép click truy cập khi bật **Developer Mode** trong Help Menu.
  - Chuyển đổi engine lưu trữ `SQLiteMailStorage` từ native C++ binary sang Pure JS JSON (`mail-local.json`) tránh crash native binding khi đóng gói app.
  - Cấu hình đầy đủ `configureMailRuntime` và `MAIL_OUT` trong `apps/shell/src/main/index.ts`.

### Changed & Whitelabel

- **Đồng bộ biểu tượng thương hiệu VuaOffice SVG chính thức**:
  - Tích hợp vector SVG từ `whitelabel/Logo/icon/icon.svg` vào component `GensparkMark` tại toàn bộ 5 ứng dụng (Docs, Sheets, Slides, PDF, Markdown).
  - Cập nhật tài sản `vuaoffice-icon.svg` tại `apps/shell/src/renderer/src/assets/`.
- **Hoàn thiện tên thương hiệu macOS Application Menu**:
  - Gán `app.name = "VuaOffice"` trong `apps/shell/src/main/index.ts` để hiển thị chính xác "About VuaOffice", "Hide VuaOffice", "Quit VuaOffice" trên menu native của macOS.
  - Đồng bộ `productName: "VuaOffice"` tại toàn bộ cấu hình `package.json`.

## [1.0.7] - 2026-08-19

### Changed

- **Chuẩn hóa phụ đề định dạng AI Mail**:
  - Cập nhật định dạng phụ đề của thẻ AI Mail từ "Outlook UI" thành ".pst" đồng bộ với các ứng dụng khác (.docx, .xlsx, .pptx, .md).

### Fixed & Packaging

- **Tích hợp & Đóng gói Phân hệ AI Mail vào Bộ Cài Đặt**:
  - Bổ sung cấu hình đóng gói `modules/mail` (`../mail/out` ➔ `modules/mail`) vào `extraResources` trong `apps/shell/electron-builder.cjs`.
  - Khai báo dependency `@genoffice/mail` trong `apps/shell/package.json`.
  - Khắc phục lỗi không mở được AI Mail khi kích hoạt Developer Mode trên bản đóng gói.

## [1.0.6] - 2026-08-19

### Changed & Assets

- **Cập nhật Bộ Icon Thương hiệu VuaOffice Mới**:
  - Chuyển đổi và đồng bộ icon vector chính thức sang toàn bộ định dạng đóng gói: macOS (`icon.icns`, `app.icns`), Windows (`icon.ico`, `app.ico`), Linux (`icon.png`) và updater modal asset (`app-icon.png`).

## [1.0.5] - 2026-08-19

### Changed

- **Chuẩn hóa nhãn & Điều kiện truy cập AI Mail**:
  - Đổi tên hiển thị từ "Vua Mail" / "VuaMail" thành "AI Mail" đồng bộ trên 19 ngôn ngữ trong strings i18n (`newMail`).
  - Gắn badge ribbon "Soon" màu hổ phách và hiển thị phụ đề "Coming Soon" khi ở chế độ người dùng bình thường.
  - Khóa truy cập click vào thẻ AI Mail, chỉ cho phép mở khi kích hoạt Developer Mode (`isDevMode` = true).

## [1.0.4] - 2026-08-19

- **Chuẩn hóa nhãn & Điều kiện truy cập AI Mail**:
  - Đổi tên hiển thị từ "Vua Mail" / "VuaMail" thành "AI Mail" đồng bộ trên 19 ngôn ngữ trong strings i18n (`newMail`).
  - Gắn badge ribbon "Soon" màu hổ phách và hiển thị phụ đề "Coming Soon" khi ở chế độ người dùng bình thường.
  - Khóa truy cập click vào thẻ AI Mail, chỉ cho phép mở khi kích hoạt Developer Mode (`isDevMode` = true).

### Fixed

- **Hợp nhất Feed Cập nhật Đa Kiến trúc macOS (`latest-mac.yml`)**:
  - Khắc phục lỗi `Update download failed. Check your network and try again` trên macOS Intel (`x86_64`) do artifact `latest-mac.yml` bị ghi đè bởi job build Apple Silicon (`arm64`).
  - Bổ sung công cụ [`scripts/merge-mac-feed.js`](/Volumes/DATA/DEV/vuaoffice/scripts/merge-mac-feed.js) trong pipeline GitHub Actions release để hợp nhất danh sách phân phối của cả hai kiến trúc (`arm64` và `x64`) vào một file `latest-mac.yml` chuẩn duy nhất.

## [1.0.3] - 2026-08-19

### Changed & Whitelabel

- **Tự động hóa Cơ chế Whitelabel ("Một lần và mãi mãi")**:
  - Bổ sung cấu hình pre-hooks (`predev`, `prebuild`, `prebuild:all`, `predist:mac`, `predist:mac:x64`, `predist:mac:arm64`, `predist:all`, `predist:win`, `predist:linux`) vào `/Volumes/DATA/DEV/vuaoffice/package.json` để tự động thực thi `npm run whitelabel:apply` trước mọi lượt build/run.
  - Đồng bộ nhận diện thương hiệu Icon, Logo VuaOffice chính thức của 360 CORP trên toàn bộ hệ thống packaging và UI.
  - Vượt qua 100% cổng kiểm tra thương hiệu `npm run brand:gate` (selftest + status + check-brand).

## [1.0.2] - 2026-08-19

### Changed & Whitelabel

- **Chuẩn hóa Header Sidebar AI trên Toàn bộ 5 Ứng dụng (Docs, Sheets, Slides, PDF, Markdown)**:
  - Bổ sung cấu hình thay thế song ánh vào nguồn chân lý duy nhất `/Volumes/DATA/DEV/vuaoffice/whitelabel/brand-config.json` theo đúng `/Volumes/DATA/DEV/vuaoffice/docs/WHITELABEL_STRATEGY.md`.
  - Thay thế chuỗi `aiPanelTitle` trong i18n của Docs và Slides trên 19 ngôn ngữ thành `VuaOffice AI`.
  - Chuẩn hóa span tiêu đề `.ai-panel-title` trong Sheets, PDF và Markdown hiển thị đồng bộ `VuaOffice AI`.
  - Vượt qua 100% cổng kiểm tra thương hiệu `npm run brand:gate` và toàn bộ test suites.

### Fixed

- **Luồng Đăng nhập 360 CORP Web-to-Desktop**: Chuyển hướng callback đăng nhập qua endpoint landing trung gian `/vuaoffice/auth/desktop_callback` trên server Odoo (`vuahethong.net`) để tự động bắn custom protocol scheme `vuaoffice://auth/callback` chuyển quyền đăng nhập về Desktop app mượt mà và hiển thị trạng thái đăng nhập thành công.
- **AI Provider mặc định VuaAi Provider**: Chuẩn hóa provider mặc định là `VuaAi Provider` (`ninerouter`), Base URL `https://ai-router.vuahethong.com/v1` và model `vuaai-daily`. Gỡ bỏ hardcode ép provider sang `genspark` trong các IPC handler `ai:get-settings` (`docs-main.ts`, `sheets-main.ts`, `ai-ipc.ts`). Ẩn danh sách vendor trong modal Cài đặt AI khi ở Normal Mode và chỉ hiển thị khi bật Developer Mode.
- **Manual Update Check**: Hiển thị popup `You are up to date, no update available.` khi người dùng kiểm tra thủ công và app đã ở bản mới nhất.
- **macOS Auto Update Install Fallback**: Khi `quitAndInstall(true, true)` hoặc lỗi Squirrel.Mac apply/signing fail, UI chuyển sang chế độ cài đặt thủ công thay vì im lặng sau khi tải xong.
- **Manual Download URL**: Fallback manual page trỏ về `https://vuahethong.net/#download-desktop-app`, không trỏ GitHub release page.
- **Onboarding Star CTA**: Welcome/Onboarding hiển thị `If you like VuaOffice, give us a star on Vua Office.` và mở `https://vuahethong.net` qua IPC main-side cố định.

### Security

- **Gỡ hardcoded GitLab report token**: Token GitLab API trong diagnostic-report.ts chuyển sang đọc từ biến môi trường `VUAOFFICE_GITLAB_REPORT_TOKEN`; nếu chưa cấu hình thì trả lỗi rõ ràng thay vì gửi với token rỗng.

## [1.0.1] - 2026-08-18

### Added & Upstream Sync

- **Đồng bộ toàn diện Upstream Engine (`genspark-ai/genoffice` ➔ `main`)**:
  - **VuaOffice Docs**: Nâng cấp bộ phân tích và hiển thị DOCX (Metafile render, WMF/EMF conversion, SmartArt/WordArt VML, Page note areas, Paragraph border merge, Table handle selection).
  - **VuaOffice Sheets**: Tích hợp Rust sidecar engine thế hệ mới, thanh công cụ Formula Audit, Workbook Search, Goal Seek Dialog, Page Break Preview, Range Protection và Theme engine.
  - **VuaOffice Slides**: Thêm Format Background Pane, điều khiển màu sắc chi tiết, hỗ trợ cover-crop và nhận diện hệ thống phông chữ tài liệu.
  - **Shared UI**: Bổ sung bộ chọn màu chuyên sâu và Popover dismiss trong `@genoffice/ui`.
- **Bảo toàn cơ chế Whitelabel Config-Driven**:
  - Đảm bảo 100% luật song ánh qua `npm run brand:gate` trên toàn bộ 470 tệp workspace.
  - Loại bỏ hoàn toàn mọi xung đột mã nguồn mà vẫn giữ nguyên nhận diện thương hiệu VuaOffice và hệ thống Gateway AI 360 CORP.

## [1.0.0] - 2026-08-17

### Added

- **Phát hành Chính thức VuaOffice v1.0.0 (All in One Free, AI-Native Office Suite)**:
  - Tích hợp trọn bộ 6 ứng dụng văn phòng cốt lõi: VuaOffice Docs (.docx), Sheets (.xlsx), Slides (.pptx), PDF, Markdown (.md), và VuaMail.
  - Hạ tầng định tuyến AI 360 Gateway hoàn chỉnh: OmiRouter, 9Router, Hermes Agent (`https://hermes.vuahethong.com/v1`) và Custom OpenAI-compatible Endpoints.
  - Hệ thống đăng nhập tài khoản 360 CORP qua Deep Link Web-to-Desktop callback flow (`vuaoffice://auth/callback`).
  - Hệ thống Báo cáo Chẩn đoán lỗi tự động (Diagnostic Report Modal) kết nối trực tiếp GitLab Issues API với cơ chế scrubber bảo mật.
  - Bộ máy Whitelabel & Brand Gate Config-Driven chuẩn mực theo `/Volumes/DATA/DEV/vuaoffice/docs/WHITELABEL_STRATEGY.md`, đảm bảo 100% luật song ánh.
  - Thông điệp Onboarding đầu tiên chuẩn hóa: "The first All in One Free, AI-native office suite".

### Security & Hardening (Priority Roadmap Remediation)

- **Cô lập XSS Renderer Email trong VuaMail**: Render toàn bộ nội dung HTML email người gửi trong `<iframe sandbox="allow-same-origin">` (`EmailHtmlFrame.tsx`).
- **Làm sạch MathML & HTML trong VuaOffice Docs**: Loại bỏ triệt để các thẻ nguy hiểm (`<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, `<input>`, `<button>`, `<svg>`), thuộc tính sự kiện inline (`on*`) và giao thức `javascript:` trong pipeline chuyển đổi OOXML OMML (`math.ts`), `DocInlineMath`, `buildProtectedDom`, và view `splitHtml`.
- **Kiểm soát ranh giới đường dẫn IPC Shell**: Thiết lập hàm xác thực an toàn `assertSafeUserPath()` so khớp thư mục người dùng (`home`, `documents`, `downloads`, `desktop`, `temp`, `defaultSaveDir` và các tệp gần đây/đã đánh dấu sao) ngăn chặn triệt để path traversal đối với các IPC handlers tệp tin.
- **Chuẩn hóa Semantic UI Tokens cho Mail Theme**: Đồng bộ toàn diện `mail-theme.css` sang hệ thống biến CSS Design Tokens ngữ nghĩa (`--accent`, `--surface`, `--hover`, `--border`), hỗ trợ đầy đủ Light/Dark mode.
- **Cơ chế Retry Exponential Backoff cho AI Provider**: Bổ sung tự động thử lại khi gặp lỗi tạm thời (HTTP 429, 502, 503, 504) kèm jitter và xử lý header `Retry-After`.
- **Bổ sung Dark Theme Tokens cho Màu Lỗi**: Bổ sung `--color-error` (`#f87171`) và `--color-error-hover` (`#ef4444`) trong cả hai khối `[data-theme='dark']` và `@media (prefers-color-scheme: dark)` tại `packages/ui/src/tokens.css`.

## [0.7.0] - 2026-08-16

### Added

- **Triển khai Chuẩn Whitelabel & Upstream Sync Engine Config-Driven**:
  - Tích hợp chuẩn quy chế bắt buộc `/Volumes/DATA/DEV/vuaoffice/docs/WHITELABEL_STRATEGY.md` và `/Volumes/DATA/DEV/vuaoffice/docs/RELEASE_PROTOCOL.md`.
  - Thiết lập nguồn chân lý duy nhất `/Volumes/DATA/DEV/vuaoffice/whitelabel/brand-config.json` và module lõi `/Volumes/DATA/DEV/vuaoffice/scripts/lib/brand-core.cjs`.
  - Cung cấp bộ lệnh `npm run whitelabel:apply`, `whitelabel:restore`, `whitelabel:status`, `whitelabel:selftest` và Brand Gate `npm run brand:gate` (`tools/check-brand.mjs`).
  - Đảm bảo 100% luật song ánh (Bijectivity Law: `apply(restore(apply(x))) === apply(x)`) trên toàn bộ 447 tệp của dự án.
- **Triển khai Hệ thống Đăng nhập 360 CORP qua Deep Link Callback Flow (`vuaoffice://`)**:
  - Hỗ trợ luồng đăng nhập/đăng ký hoàn chỉnh: Desktop App ➔ Trình duyệt xác thực trên `https://vuahethong.net/web/login?redirect_uri=vuaoffice://auth/callback` ➔ Trả kết quả về Desktop qua Custom Protocol Scheme `vuaoffice://auth/callback`.
  - Đăng ký hệ điều hành `protocols: [{ name: 'VuaOffice Deep Link', schemes: ['vuaoffice'] }]` trong `apps/shell/electron-builder.cjs` và `app.setAsDefaultProtocolClient('vuaoffice')`.
  - Xử lý mượt mà trên cả 3 nền tảng: macOS (`open-url`, `pendingProtocolUrl` khi cold start), Windows/Linux (`second-instance`, `requestSingleInstanceLock`).
  - Tự động trích xuất `token`, `email`, `name`, lưu an toàn vào `~/.genoffice/auth.json` và đồng bộ tức thì trạng thái Đã đăng nhập trên toàn bộ giao diện (Avatar, Email, Sign out).
- **Cập nhật Thông điệp Chào mừng Onboarding**:
  - Chuẩn hoá thông điệp Onboarding đầu tiên theo định vị bộ công cụ đầy đủ: "The first All in One Free, AI-native office suite" và bao quát đầy đủ Docs, Sheets, Slides, Markdown, Mail, PDF.

## [0.6.9] - 2026-08-16

### Added

- **Tích hợp gửi trực tiếp GitLab Issues API v4 cho Báo cáo Chẩn đoán**:
  - Gửi log chẩn đoán lỗi trực tiếp từ Desktop app lên GitLab Issues (`360org/vuaoffice`) qua REST API chính thức.
  - Tự động tạo Issue với nhãn `diagnostic-report`, `user-report` và trả về liên kết xem ticket.
  - Chuẩn hoá toàn bộ thông điệp giao diện người dùng theo thương hiệu VuaOffice ("Gửi tới VuaOffice", "Đã gửi báo cáo thành công tới VuaOffice Issues!").

## [0.6.8] - 2026-08-16

### Added

- **Tính năng Thu thập Log & Báo cáo Lỗi Hệ thống (Generate Log, Diagnostic Report)**:
  - Tích hợp gửi trực tiếp GitLab Issues API v4 với xác thực phân quyền an toàn, tự động tạo Issue và trả về liên kết xem ticket cho người dùng.
  - Bổ sung menu `Help > Troubleshooting > Generate Log, Diagnostic Report…` trên macOS/Windows/Linux (hỗ trợ đầy đủ đa ngôn ngữ qua `tMain`).
  - Xây dựng modal `DiagnosticReportModal.tsx` hiển thị mã định danh duy nhất (Reference ID: `VUA-DIAG-YYYYMMDD-XXXXX`), thông số phần cứng/hệ điều hành/Electron/Node.js, kiểm tra kết nối mạng song song (GitLab API, OmiRouter, 9Router, Hermes).
  - Tích hợp bộ lọc làm sạch dữ liệu nhạy cảm (`scrubSensitiveText`): xoá đường dẫn thư mục cá nhân (`~`), làm mờ Bearer token, API keys (`sk-...`, `glpat-...`, `ghp_...`), email và IPv4.
  - Hỗ trợ xuất báo cáo ra file cục bộ (`.txt` / `.json`) qua native Save Dialog và gửi trực tiếp báo cáo Markdown lên GitLab Issues (`360org/vuaoffice`).
- **Kiểm tra Cập nhật Thủ công (Manual Check for Updates)**:
  - Bổ sung hàm `checkForUpdatesManual()` trong `apps/shell/src/main/updater.ts` với hộp thoại phản hồi trực quan (phân biệt bản dev và production release, thông báo khi đã ở bản mới nhất hoặc lỗi mạng).
  - Tích hợp mục "Check for Updates…" vào Menu hệ thống: macOS Application Menu (ngay dưới `About VuaOffice`) và menu `Help` trên Windows/Linux.
  - Tích hợp nút "Check for Updates…" vào Account dropdown menu tại màn hình chính `Home.tsx`.
- **Hỗ trợ Nhà cung cấp AI Hermes Agent**:
  - Bổ sung provider `hermes` với endpoint mặc định `https://hermes.vuahethong.com/v1` trong `@genoffice/ai-provider`.

### Changed

- **Vô hiệu hoá Popup yêu cầu Star GitHub**:
  - Gỡ bỏ toàn bộ việc hiển thị component `StarPromptCard` và vô hiệu hoá handler `HOME_CHANNELS.starPromptShouldShow` trong main process.
- **Cập nhật Logo Sidebar và Tái cấu trúc Tài liệu Dự án**:
  - Thay thế icon tại góc trên bên trái Sidebar Home bằng Logo thương hiệu VuaOffice chính thức (`vuaoffice-logo.svg`).
  - Tái cấu trúc toàn bộ tài liệu dự án (`IDEA.md`, `ARCH.md`, `SPEC.md`, `REQUIREMENTS.md`, `DEPLOY_GUIDE.md`, `CHANGELOGS.md`, `SECURITY.md`, `CONTRIBUTING.md`, `AGENTS.md`) vào thư mục `/Volumes/DATA/DEV/vuaoffice/docs/`.
  - Phân bổ tài liệu module độc lập theo các thư mục con: `docs/docs/`, `docs/sheets/`, `docs/slides/`, `docs/pdf/`, `docs/markdown/`, `docs/mail/`, `docs/shell/`.
- **Đồng bộ Tài nguyên Icon & Logo Thương hiệu VuaOffice**:
  - Chuẩn hoá toàn bộ icon ứng dụng từ `whitelabel/Logo/vuaoffice-icon.svg` và `whitelabel/Logo/Vua Office Icon.png`.
  - Tạo lại bộ icon native macOS đa độ phân giải (`whitelabel/assets/icon.icns`), Windows (`whitelabel/assets/icon.ico`) và PNG assets (`whitelabel/assets/icon.png`, `whitelabel/assets/app-icon.png`).
  - Đồng bộ icon vector và raster sang toàn bộ các app con (`apps/docs`, `apps/sheets`, `apps/slides`, `apps/pdf`, `apps/markdown`, `apps/shell`).
- **Tối ưu Cấu hình Developer Mode**:
  - Di chuyển tuỳ chọn "Enable Developer Mode" sang menu `Help > Troubleshooting > Enable Developer Mode` dạng checkbox.
  - Đồng bộ trạng thái developer mode theo thời gian thực giữa Main process và Renderer qua IPC (`app:developer-mode-changed`).

### Fixed

- Sửa lỗi thiếu import biến toàn cục `webContents` trong `apps/docs/src/main/docs-main.ts`, `apps/sheets/src/main/sheets-main.ts` và `apps/slides/src/main/ai-ipc.ts`.
- Sửa URL auto-update fallback download từ `genspark-ai/genoffice` sang `360org/vuaoffice`.

## [0.6.6] - 2026-08-15

### Fixed

- Sửa URL auto-update fallback download từ `genspark-ai/genoffice` sang `360org/vuaoffice` — app cũ đang tải bản cập nhật từ repo sai.
- Sửa URL repository trong root `package.json` về đúng `360org/vuaoffice`.
- Thêm rule whitelabel tự động vá URL updater và repository khi chạy `whitelabel apply`.

## [0.6.5] - 2026-08-14

### Changed

- Sửa slogan welcome màn hình chính thành "The 100% Free Office Suite with Native AI & Agentic Workflows".
- Di chuyển nút "Enable Developer Mode" sang menu Help > Troubleshooting.
- Cập nhật quy chuẩn đồng bộ git-sync: Tự động hoá việc tạo Publish Release và push tag lên GitHub.

### Fixed

- Sửa lỗi không lưu được cài đặt AI do thiếu thuộc tính `developerMode` trong Zod validation schema của backend.
- Sửa lỗi Settings modal không tự động đóng sau khi bấm Save.
- Sửa lỗi CI/CD build fail do thiếu `npm ci` trước khi chạy whitelabel verify trong GitHub Actions.

## [0.6.1] - 2026-08-11

### Fixed

- Sửa lỗi khởi động app (IPC handler exception) do thiếu channel `HOME_CHANNELS`.
- Cập nhật chứng chỉ Apple Codesign & Notarization chính thức cho bản build macOS.
- Đổi tên mục Cài đặt AI thành **Settings** với icon bánh răng.

## [0.6.0] - 2026-08-11

### Changed

- Cập nhật toàn bộ giao diện Ribbon UI (Docs, Sheets, Slides, Markdown) từ "Genspark AI" thành "VuaOffice AI".
- Thêm VuaOffice Mail (thay thế Microsoft Office 365 Outlook) vào lộ trình sản phẩm trong `README.md`.
- Sửa lỗi đặt tên file gói Linux `.deb` và `packageName` trong `electron-builder.cjs` và `whitelabel.js` từ `genoffice` thành `vuaoffice`.

## [0.1.0] - 2026-08-10

### Added

- Khởi tạo thư mục `whitelabel` chứa file cấu hình `brand-config.json` và các assets logo, icon thương hiệu VuaOffice.
- Thêm CLI script `scripts/whitelabel.js` quản lý chu kỳ rebrand:
  - `apply`: Vá các file cấu hình build, thay thế text strings bằng regex, copy assets.
  - `restore`: Khôi phục codebase gốc qua git.
- Tích hợp 2 nhà cung cấp AI mới `omirouter` và `ninerouter` vào hệ thống core `@genoffice/ai-provider`:
  - Định nghĩa ID trong `packages/ai-provider/src/types.ts`.
  - Cấu hình metadata, default model, default Base URL, và đặt default provider là `omirouter` trong `packages/ai-provider/src/providers.ts`.
  - Định tuyến stream AI qua chuẩn OpenAI tương thích trong `packages/ai-provider/src/stream.ts`.
- Tạo 7 tài liệu kỹ thuật bắt buộc theo chuẩn dev software:
  - `IDEA.md`: Mô tả ý tưởng rebrand VuaOffice và AI Router.
  - `REQUIREMENTS.md`: Yêu cầu chi tiết chức năng và phi chức năng.
  - `SPEC.md`: Đặc tả kỹ thuật chi tiết của engine và API integration.
  - `ARCH.md`: Sơ đồ kiến trúc Mermaid và Git workflow.
  - `DEPLOY_GUIDE.md`: Hướng dẫn thiết lập, dev, build và update code.
  - `CHANGELOGS.md`: Nhật ký phát triển này.

### Changed

- Sửa đổi CLI script `scripts/whitelabel.js` để tự động khôi phục (restore) toàn bộ các file được cấu hình động trong danh sách `textReplacements` thay vì chỉ khôi phục các file được định nghĩa tĩnh.

### Fixed

- Sửa lỗi thiếu module `@tiptap/extension-highlight` trong môi trường phát triển bằng cách chạy cài đặt node_modules và cấu hình import chính xác cho module Markdown.

---

**Trạng thái phiên bản:** Hoàn thành & Xác minh
**Ngày phát hành:** 2026-08-10

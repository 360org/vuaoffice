import { describe, expect, it } from 'vitest'
import {
  parseEml,
  buildEml,
  groupIntoThreads,
  applyRules,
  resolveInlineCidImages,
} from '../src'

describe('mail-engine', () => {
  it('parses and builds EML RFC822 messages accurately', () => {
    const raw = [
      'From: "CEO John" <ceo@360.org.vn>',
      'To: "Alice" <alice@example.com>',
      'Subject: Project Kickoff Meeting',
      'Date: Sat, 15 Aug 2026 12:00:00 GMT',
      'Message-ID: <msg-123@genoffice>',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Hello team, let us meet tomorrow.',
    ].join('\r\n')

    const parsed = parseEml(raw)
    expect(parsed.subject).toBe('Project Kickoff Meeting')
    expect(parsed.from.address).toBe('ceo@360.org.vn')
    expect(parsed.from.name).toBe('CEO John')
    expect(parsed.to[0].address).toBe('alice@example.com')
    expect(parsed.bodyText).toContain('Hello team')

    const rebuilt = buildEml({
      from: parsed.from,
      to: parsed.to,
      subject: parsed.subject,
      bodyText: parsed.bodyText,
    })
    expect(rebuilt).toContain('From: "CEO John" <ceo@360.org.vn>')
    expect(rebuilt).toContain('Subject: Project Kickoff Meeting')
  })

  it('threads conversation messages correctly', () => {
    const msg1 = parseEml(
      'From: a@test.com\nTo: b@test.com\nSubject: Hi\nMessage-ID: <1@test.com>\n\nFirst message',
    )
    const msg2 = parseEml(
      'From: b@test.com\nTo: a@test.com\nSubject: Re: Hi\nMessage-ID: <2@test.com>\nIn-Reply-To: <1@test.com>\n\nSecond message',
    )

    const threads = groupIntoThreads([msg1, msg2])
    expect(threads).toHaveLength(1)
    expect(threads[0].messageCount).toBe(2)
    expect(threads[0].subject).toBe('Hi')
  })

  it('evaluates mail filter rules', () => {
    const email = parseEml(
      'From: boss@corp.com\nTo: me@corp.com\nSubject: Urgent Report\n\nPlease submit now.',
    )

    const actions = applyRules(email, [
      {
        id: 'r1',
        name: 'Star Urgent',
        enabled: true,
        matchAllConditions: true,
        conditions: [{ field: 'subject', operator: 'contains', value: 'urgent' }],
        actions: [{ type: 'markAsStarred' }],
      },
    ])

    expect(actions).toHaveLength(1)
    expect(actions[0].type).toBe('markAsStarred')
  })

  it('encodes UTF-8 headers with RFC 2047 without splitting multi-byte chars and round-trips', () => {
    const subject = 'Thông báo quyết toán thuế Quý IV năm 2026 — Đã duyệt xong!'
    const raw = buildEml({
      from: { name: 'Châu Lê 360', address: 'chau@360.org.vn' },
      to: [{ name: 'Kế toán', address: 'ketoan@congty.vn' }],
      subject,
      bodyText: 'Nội dung tiếng Việt đầy đủ dấu.',
    })

    expect(raw).toMatch(/^Subject: =\?UTF-8\?B\?/m)
    expect(raw).not.toContain('Thông báo')
    const parsed = parseEml(raw)
    expect(parsed.subject).toBe(subject)
    expect(parsed.from.name).toBe('Châu Lê 360')
    expect(parsed.bodyText).toContain('Nội dung tiếng Việt đầy đủ dấu.')
  })

  it('strips CR/LF from headers to prevent SMTP header injection', () => {
    const raw = buildEml({
      from: { name: 'User\r\nBcc: evil@attacker.test', address: 'user@360.org.vn' },
      to: [{ name: 'To', address: 'to@360.org.vn' }],
      subject: 'Hello\r\nX-Injected: true',
      bodyText: 'Safe body',
      inReplyTo: '<id@360.org.vn>\r\nX-Evil: 1',
    })

    expect(raw).not.toContain('\r\nBcc: evil@attacker.test')
    expect(raw).not.toContain('\r\nX-Injected: true')
    expect(raw).not.toContain('\r\nX-Evil: 1')
  })

  it('wraps long HTML bodies as 76-char base64 lines within RFC 5322 998-byte line limit', () => {
    const longHtml = `<p>${'Nội dung rất dài không xuống dòng '.repeat(120)}</p>`
    const raw = buildEml({
      from: { name: 'Sender', address: 'sender@360.org.vn' },
      to: [{ name: 'Recv', address: 'recv@example.com' }],
      subject: 'Long HTML',
      bodyText: 'Fallback',
      bodyHtml: longHtml,
    })

    expect(raw).toContain('Content-Transfer-Encoding: base64')
    const maxLineLen = Math.max(...raw.split('\r\n').map((l) => l.length))
    expect(maxLineLen).toBeLessThanOrEqual(76)
    expect(parseEml(raw).bodyHtml).toBe(longHtml)
  })

  it('derives Message-ID domain from sender address and RFC 2047 encodes non-ASCII attachment names', () => {
    const raw = buildEml({
      from: { name: 'Sales', address: 'sales@khachhang.vn' },
      to: [{ name: 'Buyer', address: 'buyer@doitac.vn' }],
      subject: 'Attachment',
      bodyText: 'Attached',
      attachments: [
        {
          id: 'a1',
          filename: 'Báo giá tổng hợp.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 8,
          contentBase64: Buffer.from('%PDF-1.4').toString('base64'),
        },
      ],
    })

    expect(raw).toMatch(/^Message-ID: <msg-[^>]+@khachhang\.vn>$/m)
    expect(raw).toContain('filename="=?UTF-8?B?')
    const parsed = parseEml(raw)
    expect(parsed.attachments).toHaveLength(1)
    expect(parsed.attachments[0].filename).toBe('Báo giá tổng hợp.pdf')
  })

  it('skips RFC 2046 MIME preamble, inlines cid: images into data URLs, and keeps real image attachment bytes', () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02])
    const pngB64 = pngBytes.toString('base64')
    const raw = [
      'From: "Partner" <partner@vendor.vn>',
      'To: "Chau" <chau@360.org.vn>',
      'Subject: Outlook MIME Inline & Attachment Test',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="outer-b"',
      '',
      'This is a multipart message in MIME format.',
      '',
      '--outer-b',
      'Content-Type: multipart/related; boundary="rel-b"',
      '',
      'This is a multipart message in MIME format.',
      '--rel-b',
      'Content-Type: text/html; charset="utf-8"',
      'Content-Transfer-Encoding: 7bit',
      '',
      '<html><body><p>Xin chào</p><img src="cid:image002.png@01DC55AA.12345678" /></body></html>',
      '--rel-b',
      'Content-Type: image/png; name="image002.png"',
      'Content-Transfer-Encoding: base64',
      'Content-ID: <image002.png@01DC55AA.12345678>',
      'Content-Disposition: inline; filename="image002.png"',
      '',
      pngB64,
      '--rel-b--',
      '--outer-b',
      'Content-Type: image/png; name="photo-evidence.png"',
      'Content-Transfer-Encoding: base64',
      'Content-Disposition: attachment; filename="photo-evidence.png"',
      '',
      pngB64,
      '--outer-b--',
      'Trailing epilogue text should be ignored.',
    ].join('\r\n')

    const parsed = parseEml(raw)
    expect(parsed.bodyText).not.toContain('This is a multipart message in MIME format')
    expect(parsed.bodyHtml).not.toContain('cid:image002.png')
    expect(parsed.bodyHtml).toContain(`src="data:image/png;base64,${pngB64}"`)
    // Inline cid image consumed by HTML must not clutter regular attachments; real attachment must remain
    expect(parsed.attachments).toHaveLength(1)
    expect(parsed.attachments[0].filename).toBe('photo-evidence.png')
    expect(parsed.attachments[0].mimeType).toBe('image/png')
    expect(parsed.attachments[0].contentBase64).toBe(pngB64)
    expect(parsed.attachments[0].sizeBytes).toBe(pngBytes.length)
  })

  it('resolveInlineCidImages replaces cached cid: and filename matches safely', () => {
    const html =
      '<p>Logo: <img src="cid:logo01@corp.vn"><img src="cid:missing@corp.vn"></p>'
    const resolved = resolveInlineCidImages(html, [
      {
        filename: 'logo01.png',
        mimeType: 'image/png',
        contentId: '<logo01@corp.vn>',
        contentBase64: 'AAAA',
      },
    ])
    expect(resolved).toContain('src="data:image/png;base64,AAAA"')
    expect(resolved).toContain('src="cid:missing@corp.vn"')
  })

  it('decodes Outlook 16.0 mixed UTF-8 + stray 0xA0 NBSP (8bit / QP / base64) and Windows-1252 Buffer without U+FFFD', () => {
    const FFFD = String.fromCharCode(0xfffd)
    // 1. Raw Buffer với Content-Transfer-Encoding: 8bit + charset=utf-8 có lẫn byte lẻ 0xA0 (Outlook <o:p>&nbsp;</o:p>)
    const head = Buffer.from(
      [
        'From: "Sealtech Vietnam" <info@sealtech.com.vn>',
        'To: "Vu" <vu.nt@khanhgia.com>',
        'Subject: RE: 26.254.NTV - RFQ. Gaskets',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset="utf-8"',
        'Content-Transfer-Encoding: 8bit',
        '',
        '',
      ].join('\r\n'),
      'ascii',
    )
    const bodyUtf8WithStrayA0 = Buffer.concat([
      Buffer.from('Dear Mr. Vũ,\r\n\r\n ', 'utf8'),
      Buffer.from([0xa0]),
      Buffer.from('\r\n\r\n ', 'utf8'),
      Buffer.from([0xa0]),
      Buffer.from('\r\n\r\nThời hạn báo giá 15 ngày nhé bạn. Ms. Kiều', 'utf8'),
    ])
    const parsed8bit = parseEml(Buffer.concat([head, bodyUtf8WithStrayA0]))
    expect(parsed8bit.bodyText).not.toContain(FFFD)
    expect(parsed8bit.snippet).not.toContain(FFFD)
    expect(parsed8bit.bodyText).toContain('Dear Mr. Vũ,')
    expect(parsed8bit.bodyText).toContain('Thời hạn báo giá 15 ngày nhé bạn. Ms. Kiều')
    expect(parsed8bit.snippet).toBe('Dear Mr. Vũ, Thời hạn báo giá 15 ngày nhé bạn. Ms. Kiều')

    // 2. Quoted-printable với =A0 đơn lẻ trong charset="utf-8" (Outlook QP)
    const rawQp = [
      'From: info@sealtech.com.vn',
      'To: vu.nt@khanhgia.com',
      'Subject: Outlook QP stray A0',
      'Content-Type: text/plain; charset="utf-8"',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      'Dear Mr. V=C5=A9,\r\n\r\n =A0\r\n\r\nXin =C4=91=C6=B0=E1=BB=A3c th=C3=B4ng tin!',
    ].join('\r\n')
    const parsedQp = parseEml(rawQp)
    expect(parsedQp.bodyText).not.toContain(FFFD)
    expect(parsedQp.snippet).not.toContain(FFFD)
    expect(parsedQp.snippet).toBe('Dear Mr. Vũ, Xin được thông tin!')

    // 3. Base64 với byte 0xA0 lạc giữa tiếng Việt UTF-8
    const rawB64 = [
      'From: info@sealtech.com.vn',
      'To: vu.nt@khanhgia.com',
      'Subject: Outlook Base64 stray A0',
      'Content-Type: text/plain; charset="utf-8"',
      'Content-Transfer-Encoding: base64',
      '',
      bodyUtf8WithStrayA0.toString('base64'),
    ].join('\r\n')
    const parsedB64 = parseEml(rawB64)
    expect(parsedB64.bodyText).not.toContain(FFFD)
    expect(parsedB64.snippet).toBe('Dear Mr. Vũ, Thời hạn báo giá 15 ngày nhé bạn. Ms. Kiều')

    // 4. Raw Buffer dùng charset=windows-1252 (8bit) với smart quotes & café không bị vỡ thành U+FFFD
    const rawWin1252 = Buffer.concat([
      Buffer.from(
        [
          'From: vendor@eu.example',
          'To: admin@khanhgia.com',
          'Subject: Caf',
        ].join('\r\n'),
        'ascii',
      ),
      Buffer.from([0xe9]),
      Buffer.from(
        [
          '',
          'Content-Type: text/plain; charset="windows-1252"',
          'Content-Transfer-Encoding: 8bit',
          '',
          '',
        ].join('\r\n'),
        'ascii',
      ),
      Buffer.from([0x93, 0x43, 0x61, 0x66, 0xe9, 0x20, 0x96, 0x20, 0x31, 0x30, 0x80, 0x94]),
    ])
    const parsedWin = parseEml(rawWin1252)
    expect(parsedWin.subject).toBe('Café')
    expect(parsedWin.bodyText).toBe('“Café – 10€”')
    expect(parsedWin.snippet).not.toContain(FFFD)
  })
})

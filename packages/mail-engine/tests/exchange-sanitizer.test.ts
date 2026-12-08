import { describe, expect, it } from 'vitest'
import {
  buildSmtpResolver,
  decodeImceaexToLegacyDn,
  isExchangeLegacyAddress,
  isValidSmtpAddress,
  parseEml,
  sanitizeAddressList,
  sanitizeRawEmlHeaders,
  sanitizeSingleAddress,
  splitAddressHeader,
  splitMboxToRawEmls,
} from '../src'

describe('exchange-sanitizer (Exchange → IMAP RFC 5322)', () => {
  it('Case 1: cleans real Outlook Exchange single-quoted & duplicated recipients cleanly', () => {
    const rawHeader = [
      "'huentn@pvtrans.com' <huentn@pvtrans.com>",
      "'yennts@vnh.com.vn' <yennts@vnh.com.vn>",
      "'sontc@vnh.com.vn' <sontc@vnh.com.vn>",
      "'ducnv@vnh.com.vn' <ducnv@vnh.com.vn>",
      'Thang Long Marine Agency <shipping.agency@tlmarine.vn>',
      'shipping.agency@tlmarine.vn',
    ].join('; ')

    const res = sanitizeAddressList(rawHeader)
    expect(res.unresolvedExchange).toHaveLength(0)
    expect(res.addresses.map((a) => a.address)).toEqual([
      'huentn@pvtrans.com',
      'yennts@vnh.com.vn',
      'sontc@vnh.com.vn',
      'ducnv@vnh.com.vn',
      'shipping.agency@tlmarine.vn',
    ])
    // Giữ tên hiển thị giàu thông tin hơn khi gộp trùng
    const marine = res.addresses.find((a) => a.address === 'shipping.agency@tlmarine.vn')
    expect(marine?.name).toBe('Thang Long Marine Agency')
    // Không còn dấu nháy đơn trong tên hiển thị sau khi strip
    for (const a of res.addresses) {
      expect(a.name).not.toContain("'")
      expect(isValidSmtpAddress(a.address)).toBe(true)
    }
    expect(res.cleanedCount).toBeGreaterThanOrEqual(4)
    expect(res.dedupedCount).toBe(1)
  })

  it('Case 2: resolves EX:, X.500, LegacyExchangeDN, and IMCEAEX addresses via multi-source resolver', () => {
    const legacyDn =
      '/o=ExchangeLabs/ou=Exchange Administrative Group (FYDIBOHF23SPDLT)/cn=Recipients/cn=00034001-huentn'
    const imceaex =
      'IMCEAEX-_o=ExchangeLabs_ou=Exchange+20Administrative+20Group_cn=Recipients_cn=ducnv@vnh.com.vn'

    expect(isExchangeLegacyAddress(`EX:${legacyDn}`)).toBe(true)
    expect(isExchangeLegacyAddress(imceaex)).toBe(true)
    expect(decodeImceaexToLegacyDn(imceaex)?.legacyDn).toContain('/cn=ducnv')

    const resolver = buildSmtpResolver({
      contacts: [{ name: 'Nguyen Thi Hue', email: 'huentn@pvtrans.com' }],
      bodyTexts: ['From: Nguyen Van Duc <ducnv@vnh.com.vn>\nSent: Monday'],
    })

    const r1 = sanitizeSingleAddress(`"Nguyen Thi Hue" <EX:${legacyDn}>`, resolver)
    expect(r1.status).toBe('valid')
    expect(r1.wasExchange).toBe(true)
    expect(r1.address?.address).toBe('huentn@pvtrans.com')

    const r2 = sanitizeSingleAddress(imceaex, resolver)
    expect(r2.status).toBe('valid')
    expect(r2.wasExchange).toBe(true)
    expect(r2.address?.address).toBe('ducnv@vnh.com.vn')
  })

  it('Case 3: never fabricates SMTP address for unknown LegacyExchangeDN', () => {
    const unknownEx =
      'EX:/o=ExchangeLabs/ou=Exchange Administrative Group/cn=Recipients/cn=99999-mystery'
    const res = sanitizeSingleAddress(unknownEx)
    expect(res.status).toBe('unresolved_exchange')
    expect(res.address).toBeUndefined()
    expect(res.unresolved?.legacyDn).toContain('/cn=99999-mystery')
  })

  it('Case 4: parseEml auto-resolves EX: header from quoted body SMTP addresses', () => {
    const rawEml = [
      'From: "Hue Nguyen" <EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=huentn>',
      "To: 'yennts@vnh.com.vn' <yennts@vnh.com.vn>, 'sontc@vnh.com.vn' <sontc@vnh.com.vn>",
      'Subject: Shipment Schedule Update',
      'Date: Mon, 07 Dec 2026 08:30:00 +0700',
      'Message-ID: <ex-body-resolve-01@pvtrans.com>',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Hi team, please confirm ETA.',
      '--- Original Message ---',
      'From: Hue Nguyen <huentn@pvtrans.com>',
    ].join('\r\n')

    const parsed = parseEml(rawEml)
    expect(parsed.from.address).toBe('huentn@pvtrans.com')
    expect(parsed.to.map((t) => t.address)).toEqual(['yennts@vnh.com.vn', 'sontc@vnh.com.vn'])
  })

  it('Case 5: sanitizeRawEmlHeaders rewrites Exchange headers losslessly while preserving MIME body & Message-ID', () => {
    const attachmentBase64 = 'JVBERi0xLjQKMSAwIG9iago8PD4+CmVuZG9iag=='
    const rawEml = [
      'From: "Hue Nguyen" <EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=huentn>',
      "To: 'yennts@vnh.com.vn' <yennts@vnh.com.vn>; shipping.agency@tlmarine.vn; Thang Long Marine Agency <shipping.agency@tlmarine.vn>",
      "Cc: 'ducnv@vnh.com.vn' <ducnv@vnh.com.vn>",
      'Date: Mon, 07 Dec 2026 09:00:00 +0700',
      'Message-ID: <lossless-check-99@pvtrans.com>',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="BOUND_EX_1"',
      '',
      '--BOUND_EX_1',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Exact body text with Vietnamese: Báo giá vận tải biển.',
      '--BOUND_EX_1',
      'Content-Type: application/pdf; name="quote.pdf"',
      'Content-Transfer-Encoding: base64',
      '',
      attachmentBase64,
      '--BOUND_EX_1--',
    ].join('\r\n')

    const resolver = buildSmtpResolver({
      explicitMap: { huentn: 'huentn@pvtrans.com' },
    })
    const out = sanitizeRawEmlHeaders(rawEml, resolver)
    expect(out.changed).toBe(true)
    expect(out.resolvedExchangeCount).toBe(1)
    expect(out.rawEml).toContain('From: Hue Nguyen <huentn@pvtrans.com>')
    expect(out.rawEml).toContain('yennts@vnh.com.vn')
    expect(out.rawEml).toContain('Thang Long Marine Agency <shipping.agency@tlmarine.vn>')
    expect(out.rawEml).not.toContain('EX:/o=ExchangeLabs')
    expect(out.rawEml).not.toContain("'yennts@vnh.com.vn'")
    expect(out.rawEml).toContain('Message-ID: <lossless-check-99@pvtrans.com>')
    expect(out.rawEml).toContain('Exact body text with Vietnamese: Báo giá vận tải biển.')
    expect(out.rawEml).toContain(attachmentBase64)
  })

  it('Case 6: splitMboxToRawEmls splits multi-message mbox and unescapes >From lines', () => {
    const mbox = [
      'From huentn@pvtrans.com Mon Dec  7 08:00:00 2026',
      'From: huentn@pvtrans.com',
      'To: ducnv@vnh.com.vn',
      'Subject: First',
      '',
      'Hello',
      '>From the desk of Hue',
      '',
      'From sontc@vnh.com.vn Mon Dec  7 09:00:00 2026',
      'From: sontc@vnh.com.vn',
      'To: yennts@vnh.com.vn',
      'Subject: Second',
      '',
      'World',
    ].join('\n')

    const items = splitMboxToRawEmls(mbox)
    expect(items).toHaveLength(2)
    expect(items[0]).toContain('Subject: First')
    expect(items[0]).toContain('\nFrom the desk of Hue')
    expect(items[1]).toContain('Subject: Second')
  })

  it('Case 7: splitAddressHeader respects commas inside quoted display names', () => {
    const header = '"Nguyen, Hue" <huentn@pvtrans.com>; "Tran, Son" <sontc@vnh.com.vn>'
    const parts = splitAddressHeader(header)
    expect(parts).toEqual([
      '"Nguyen, Hue" <huentn@pvtrans.com>',
      '"Tran, Son" <sontc@vnh.com.vn>',
    ])
  })
})

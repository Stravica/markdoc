# Link Security Test

This document tests various types of links to ensure proper security handling.

## Safe External Links

These should open in the system browser:

- [Anthropic](https://www.anthropic.com)
- [GitHub](https://github.com)
- [HTTP Link](http://example.com)

## Dangerous Links (Should be blocked)

These should be blocked by the security handler:

- [JavaScript XSS](javascript:alert('XSS Attack!'))
- [Data URL](<data:text/html,%3Cscript%3Ealert('XSS')%3C/script%3E>)
- [VBScript](<vbscript:msgbox("XSS")>)
- [File Protocol](file:///etc/passwd)

## Same-Page Anchors

These should work normally:

- [Jump to Dangerous Links](#dangerous-links-should-be-blocked)
- [Back to Top](#link-security-test)

## Relative Links

These should be handled appropriately:

- [Another Markdown File](./README.md)
- [Up One Level](../other-file.md)
- [Nested Path](./docs/guide.md)

## Malformed Links

These should be rejected:

- [Empty](javascript:)
- [Spaces](<javascript:alert('spaced')>)
- [Case Variation](<JaVaScRiPt:alert('case')>)

## HTML Injection Tests

If HTML sanitization is working, these should not execute:

<img src=x onerror="alert('XSS')">

<script>alert('Direct script tag')</script>

<iframe src="javascript:alert('iframe XSS')"></iframe>

## Markdown Link with HTML

[Click me<img src=x onerror="alert('XSS')">](https://example.com)

## Test Complete

If you can see this text and all dangerous links were blocked, the security implementation is working correctly.

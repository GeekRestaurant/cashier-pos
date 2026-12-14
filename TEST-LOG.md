# Test log (mock server)
## API checks with curl, 2026-12-14 (run with AI help)
| Test | Expected | Result |
|---|---|---|
| Positive: pay A1001 with 500 | 200 | Passed |
| Positive: cancel A1001 | 200 | Passed |
| Negative: no key | 401 UNAUTHORIZED | Passed |
| Negative: kitchen key lists orders | 403 FORBIDDEN | Passed |
| Negative: amount 1 | 400 INSUFFICIENT_PAYMENT | Passed |
| Negative: pay twice | 409 ALREADY_PAID | Passed |
| Negative: cancel A9999 | 404 ORDER_NOT_FOUND | Passed |

## Screen tests (Chloe to run and fill in)
| Test | Expected | Result |
|---|---|---|
| Log in with cashier-test | Open orders appear | Passed |
| Pay A1001 with 500 | Change ₱270 shown | Passed |
| Cancel an order and confirm | Order leaves the list | Passed |
| Wrong key | Error message | Passed |
| Empty or low cash | "Enter at least" message | Passed |
| Stop the mock server | "Cannot reach the server" | Passed |
| Search A1002 | Only A1002 shown | Passed |
| Search A9999 | "No open order with that number" | Passed |
| Create order with no items | "Choose at least one item" | Passed |
| Create order, then pay it | Order created, change shown | Passed |
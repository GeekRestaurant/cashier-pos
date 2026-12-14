# Grazia Cashier POS
Cashier screen: search open orders, create assisted orders, record cash payments, cancel orders.

## Prerequisites and install
A web browser and Node.js 20+ (for the mock server). The app itself needs no install.

## Configuration
`BASE_URL` in `config.js` is the only setting.

## Start and stop
1. In Documentation/mock-server: `node mock-server.js`
2. Open `index.html`, enter your name and the mock key `cashier-test`.
3. Stop the server with Ctrl + C and close the browser tab.

## API used
| Method | Path | Key |
|---|---|---|
| GET | /api/v1/menu | not required |
| GET | /api/v1/orders | cashier |
| POST | /api/v1/orders | not required |
| PATCH | /api/v1/orders/{no}/payment | cashier |
| POST | /api/v1/orders/{no}/cancel | cashier |

## Security notes
The key is typed at login, kept in memory only and never committed. Server text is shown with `textContent`.
Login is a test approach: the key is checked by the server, and the name is recorded for audit.

## Troubleshooting
- "Cannot reach the server": start the mock, or check `BASE_URL`.
- "A valid X-Staff-Key header is required": retype the key.

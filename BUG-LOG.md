# Bug log
| ID | Component | Problem | Evidence | Suspected cause | Fix tried | Result |
|---|---|---|---|---|---|---|
| POS-001 | Mock server | Cashier key can call PATCH /orders/{no}/preparing; the contract lists it under the Kitchen key | curl with cashier-test on A1002 returned 200 | Mock allows both roles | None (report to Gian) | Open |
| POS-002 | Mock server | GET /orders/{no} for a paid order has no payment, subtotal or payment_method fields (check against API-CONTRACT.md) | curl A1002 returned only order_no, status, items, total, created_at | Mock sends a public-safe view | Receipt falls back to the order list for payment details | Open, report to Gian |
| POS-003 | Mock server / kiosk | Mock does not save or return an order type (dine in / take out); the contract has no field for it | POST /orders with order_type returns an order without it | Field not designed yet | Cashier remembers the type of orders it creates in the browser; kiosk orders need Gian to add the field | Open, report to Gian |

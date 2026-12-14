# Bug log
| ID | Component | Problem | Evidence | Suspected cause | Fix tried | Result |
|---|---|---|---|---|---|---|
| POS-001 | Mock server | Cashier key can call PATCH /orders/{no}/preparing; the contract lists it under the Kitchen key | curl with cashier-test on A1002 returned 200 | Mock allows both roles | None (report to Gian) | Open |

// The key stays in memory only: it is never saved or committed.
let staffKey = '';
let staffName = '';
let orders = [];
let selectedNo = null;
let busy = false;
let timer = null;
let menu = [];
let orderType = null;   // chosen by the cashier for a new order
let fresh = {};         // paid orders re-read from the server, used for receipts
let cart = {};          // item id -> quantity
let category = 'All';
let filter = 'All';

const $ = id => document.getElementById(id);
const money = n => Math.round(n * 100) / 100;
// kind: 'info' (default), 'ok' (success) or 'error'; it only changes the colour.
const say = (text, kind = 'info') => { $('message').textContent = text; $('message').dataset.kind = kind; };

// Creates an element using textContent, so server text is never run as HTML.
function el(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

// Every request goes through here so headers and errors are handled once.
async function api(path, method = 'GET', body) {
  const headers = { 'X-Staff-Key': staffKey };
  if (staffName) headers['X-Staff-Name'] = staffName;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE_URL + path, { method, headers, body: body && JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(json.error?.message || 'Request failed (' + res.status + ').');
    error.code = json.error?.code;
    error.status = res.status;
    throw error;
  }
  return json.data;
}

function showError(error) {
  console.error(error.code || error);
  const messages = { 401: 'Wrong or missing staff key. Log in again.', 404: 'Order not found.', 409: 'This order was already paid or changed. Check the order list.' };
  if (error.code === 'INSUFFICIENT_PAYMENT') return say('The amount received is not enough.', 'error');
  say(error instanceof TypeError ? 'Cannot reach the server. Check that it is running.' : messages[error.status] || error.message, 'error');
}

async function loadOrders() {
  try {
    const all = await api('/api/v1/orders');
    orders = all.filter(o => !['COMPLETED', 'CANCELLED'].includes(o.fulfillment_status));
    renderList();
    // Close the panel if the selected order was finished or changed elsewhere.
    const panel = $('detail').dataset;
    if (selectedNo && panel.status !== statusOf(selectedNo)) renderDetail();
    return true;
  } catch (error) {
    showError(error);
    return false;
  }
}

const find = no => orders.find(o => o.order_no === no);
const statusOf = no => { const o = find(no); return o ? statusText(o) : ''; };

// Same rules as the public display in the API contract.
function statusText(order) {
  if (order.payment_status === 'PENDING') return 'Waiting for payment';
  return order.fulfillment_status === 'READY' ? 'Ready' : 'Preparing';
}

function tabs(id, names, active, choose) {
  $(id).replaceChildren(...names.map(name => {
    const tab = el('button', name, name === active ? 'tab active' : 'tab');
    tab.onclick = () => choose(name);
    return tab;
  }));
}

// The cashier must pick Dine in or Take out for every new order.
function renderOrderType() {
  tabs('ordertype', Object.values(ORDER_TYPES), ORDER_TYPES[orderType], name => {
    orderType = Object.keys(ORDER_TYPES).find(key => ORDER_TYPES[key] === name);
    renderOrderType();
  });
}

// Shows the ID check when the kiosk order has a discount waiting for the cashier.
function discountBox(order, onChange) {
  const d = order.discount;
  const box = el('div', '', 'idbox');
  box.append(el('strong', `Discount: ${d.label} (${Math.round(d.rate * 100)}%). Check the customer's ID.`));
  [['ID valid', true], ['ID not valid', false]].forEach(([text, value]) => {
    const radio = el('input', '');
    radio.type = 'radio';
    radio.name = 'idcheck';
    radio.onchange = () => onChange(value);
    const label = el('label', ' ' + text);
    label.prepend(radio);
    box.append(label);
  });
  return [box];
}

const ago = iso => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  return minutes < 1 ? 'just now' : minutes < 60 ? minutes + ' min ago' : Math.floor(minutes / 60) + ' h ago';
};

// The real backend should save the order type (ORDER_TYPE_FIELD in config.js).
// Until it does, orders made at this cashier remember their type in this browser.
const typeKey = o => o.order_no + '|' + o.created_at;
function rememberType(order, type) {
  try {
    const saved = JSON.parse(localStorage.getItem('orderTypes') || '{}');
    saved[typeKey(order)] = type;
    localStorage.setItem('orderTypes', JSON.stringify(saved));
  } catch (error) { console.error(error); }
}
function typeOf(order) {
  let local;
  try { local = JSON.parse(localStorage.getItem('orderTypes') || '{}')[typeKey(order)]; } catch (error) { local = undefined; }
  return ORDER_TYPES[order[ORDER_TYPE_FIELD]] || ORDER_TYPES[local] || '';
}

const METHODS = { CASH: 'Cash', QRPH: 'QR Ph', CARD: 'Card' };

function renderList() {
  tabs('filters', ['All', 'Waiting for payment', 'Preparing', 'Ready'], filter, name => { filter = name; renderList(); });
  const wanted = $('search').value.trim().toUpperCase();
  const shown = orders.filter(o => o.order_no.includes(wanted) && (filter === 'All' || statusText(o) === filter));
  // Orders waiting for payment come first, oldest first, so nobody is forgotten.
  const rank = o => (statusText(o) === 'Waiting for payment' ? 0 : 1);
  shown.sort((a, b) => rank(a) - rank(b) || String(a.created_at).localeCompare(String(b.created_at)));
  const counts = { All: orders.length };
  orders.forEach(o => { counts[statusText(o)] = (counts[statusText(o)] || 0) + 1; });
  [...$('filters').children].forEach(b => b.append(el('span', String(counts[b.textContent] || 0), 'count')));
  $('list').replaceChildren(...shown.map(o => {
    const button = el('button', `${o.order_no}  ₱${o.total}`, o.order_no === selectedNo ? 'order selected' : 'order');
    button.append(el('span', statusText(o), 'badge ' + statusText(o).split(' ')[0]));
    // What the customer chose at the kiosk, so the cashier sees it at a glance.
    const info = [o.created_at ? ago(o.created_at) : null, METHODS[o.payment_method], o.discount?.label].filter(Boolean).join(' · ');
    if (typeOf(o)) button.append(el('span', typeOf(o), 'type'));
    if (info) button.append(el('small', info, 'info'));
    button.onclick = () => { selectedNo = o.order_no; renderList(); renderDetail(); };
    return button;
  }));
  if (!shown.length) $('list').append(el('p', 'No matching open order.'));
}

// Only redrawn on selection or status change, so typing is not erased by polling.
function renderDetail() {
  const box = $('detail');
  const order = fresh[selectedNo] || find(selectedNo);
  box.classList.remove('qrmode');
  box.classList.toggle('receipt', !!order && order.payment_status === 'PAID');
  box.dataset.status = order ? statusText(order) : '';
  if (!order) return box.replaceChildren(el('p', 'Select an order.'));

  const paid = order.payment_status === 'PAID';
  const parts = [el('h2', (paid ? 'Receipt ' : 'Order ') + order.order_no), el('p', statusText(order))];
  // Summary shown whenever an order is opened: type, payment and discount.
  const known = METHODS[order.payment_method] || METHODS[order.payment?.method];
  const payRow = line('Payment', known || (paid ? '-' : 'Not chosen yet'));
  const summary = el('div', '', 'summary');
  summary.append(line('Order type', typeOf(order) || 'Not set'), payRow);
  if (order.discount) {
    const d = order.discount;
    summary.append(line('Discount', `${d.label} (${Math.round(d.rate * 100)}%)` + (d.status === 'PENDING_VERIFICATION' ? ' - check ID' : '')));
  }
  parts.push(summary);
  order.items.forEach(i => parts.push(el('p', `${i.quantity} × ${i.name}: ₱${i.line_total}`)));
  parts.push(el('h3', 'Total: ₱' + order.total));

  if (order.payment_status === 'PENDING') {
    const input = el('input', '');
    input.type = 'number';
    input.min = 0;
    input.step = 'any';
    input.placeholder = 'Cash received';
    const pay = el('button', 'Record payment');
    const discountPending = order.discount?.status === 'PENDING_VERIFICATION';
    let idValid = null;                       // null = no ID check needed, or not chosen yet
    const due = () => (idValid === false ? order.subtotal : order.total);
    const amountDue = el('h3', '');
    pay.onclick = () => recordPayment(order, method, input.value, pay, discountPending ? idValid : null, due());
    const preview = el('p', '');
    input.oninput = () => {
      const change = Number(input.value) - due();
      preview.textContent = input.value === '' ? '' : change < 0 ? `Short by ₱${money(-change)}` : `Change: ₱${money(change)}`;
    };
    const quick = el('div', '', 'tabs');
    ['Exact', 200, 500, 1000].forEach((value, i) => {
      const button = el('button', i === 0 ? 'Exact' : '₱' + value, 'tab');
      button.onclick = () => { input.value = i === 0 ? due() : value; input.oninput(); };
      quick.append(button);
    });
    // Cash needs an amount. QRPH and card are checked outside the app, then confirmed here.
    let method = 'CASH';
    const cashBox = el('div', '');
    const qr = el('img', '', 'qr');
    qr.alt = 'Store QR Ph code';
    qr.onerror = () => qr.replaceWith(el('p', 'No QR image yet. Add qr.png to the app folder.'));
    qr.src = 'qr.png';
    const qrBox = el('div', '');
    qrBox.append(qr);
    cashBox.append(quick, input, preview);
    const note = el('p', '');
    const choices = el('div', '', 'tabs');
    const choose = chosen => {
      method = chosen;
      if (!order.payment_method) payRow.lastChild.textContent = METHODS[chosen] + ' (selected by you)';
      amountDue.textContent = 'Amount due: ' + peso(due());
      pay.disabled = discountPending && idValid === null;
      input.oninput();
      [...choices.children].forEach(b => { b.className = b.dataset.method === chosen ? 'tab active' : 'tab'; });
      cashBox.hidden = chosen !== 'CASH';
      qrBox.hidden = chosen !== 'QRPH';
      $('detail').classList.toggle('qrmode', chosen === 'QRPH');   // big QR pop-up
      note.textContent = chosen === 'QRPH' ? `Ask the customer to scan the store's QR Ph code and pay ₱${money(due())}. Check that it arrived.`
        : chosen === 'CARD' ? `Charge ₱${money(due())} on the card terminal. Check that it was approved.` : '';
      pay.textContent = chosen === 'CASH' ? (preset ? 'Confirm cash payment' : 'Record payment') : 'Confirm ' + (chosen === 'QRPH' ? 'QR Ph' : 'card') + ' payment';
    };
    [['CASH', 'Cash'], ['QRPH', 'QR Ph'], ['CARD', 'Card']].forEach(([value, label]) => {
      const button = el('button', label, 'tab');
      button.dataset.method = value;
      button.onclick = () => choose(value);
      choices.append(button);
    });
    // The kiosk already recorded the customer's choice. The cashier only confirms.
    const preset = METHODS[order.payment_method] ? order.payment_method : null;
    choose(preset || 'CASH');
    if (preset) {
      choices.hidden = true;
      parts.push(el('div', `Customer chose at the kiosk: ${METHODS[preset]}`, 'chosen'));
    }
    const box = discountPending ? discountBox(order, valid => { idValid = valid; choose(method); }) : [];
    parts.push(...box, amountDue, el('p', 'Mode of payment'), choices, note, qrBox, cashBox, pay);
  } else if (order.payment) {
    parts.push(el('p', `Paid by: ${order.payment.method}`), el('p', `Amount received: ₱${order.payment.amount_received}`), el('p', `Change: ₱${order.payment.change}`), el('p', 'Thank you for dining at Grazia!'));
  }
  const cancel = el('button', 'Cancel order');
  cancel.onclick = () => cancelOrder(order, cancel);
  parts.push(el('p', ''), cancel);
  if (!paid) {
    const close = el('button', 'Close', 'tab');
    close.onclick = () => { selectedNo = null; renderList(); renderDetail(); };
    const sheet = el('div', '', 'sheet');
    sheet.append(...parts, close);
    return box.replaceChildren(sheet);
  }

  // A paid order is shown as a pop-up receipt.
  const print = el('button', 'Print');
  print.onclick = () => window.print();
  const next = el('button', 'New order');
  next.onclick = () => { delete fresh[selectedNo]; selectedNo = null; renderList(); renderDetail(); };
  const actions = el('div', '', 'tabs actions');
  actions.append(print, next, cancel);
  const paper = buildReceipt(order);
  paper.append(actions);
  box.replaceChildren(paper);
}

// One receipt line: label on the left, value on the right.
function line(left, right, className = '') {
  const row = el('div', '', 'line ' + className);
  row.append(el('span', left), el('span', right));
  return row;
}

const peso = n => '₱' + Number(n).toFixed(2);
const rule = () => el('div', '', 'rule');

// Every value comes from the order the server saved.
function buildReceipt(order) {
  // The single-order reply may not include payment details, so fall back to the order list.
  const pay = order.payment || find(order.order_no)?.payment || {};
  const subtotal = order.subtotal ?? order.total;
  const method = order.payment_method || pay.method;
  const names = { CASH: 'Cash', QRPH: 'QR Ph', CARD: 'Card' };
  const paper = el('div', '', 'paper');
  paper.append(
    el('h1', 'Grazia Restaurant'),
    el('div', 'SCHOOL DEMO - NOT AN OFFICIAL RECEIPT', 'small'),
    rule(), el('div', 'ORDER NO.'), el('div', order.order_no, 'number'),
    line('Date', new Date(order.created_at).toLocaleString('en-PH')));
  if (typeOf(order)) paper.append(line('Order type', typeOf(order), 'bold'));
  if (staffName) paper.append(line('Cashier', staffName));
  paper.append(rule(), line('ITEM', 'AMOUNT', 'bold'));
  order.items.forEach(i => paper.append(
    line(`${i.quantity} × ${i.name}`, peso(i.line_total)),
    el('div', `@ ${peso(i.unit_price)} each`, 'each')));
  paper.append(rule(), line('Subtotal', peso(subtotal)));
  if (order.discount?.status === 'VERIFIED') paper.append(line(order.discount.label, '-' + peso(order.discount.amount)));
  paper.append(line('TOTAL', peso(order.total), 'total'), line('Paid by', names[method] || method));
  if (pay.amount_received !== undefined) paper.append(line('Amount received', peso(pay.amount_received)));
  if (method === 'CASH' && pay.amount_received !== undefined) paper.append(line('Change', peso(pay.amount_received - order.total)));
  paper.append(rule(), el('div', 'Thank you for dining with us!'), el('div', '', 'barcode'), el('div', order.order_no, 'small'));
  return paper;
}

// Blocks double clicks while a request is being sent.
async function act(button, work) {
  if (busy) return;
  busy = true;
  button.disabled = true;
  try { await work(); }
  catch (error) { showError(error); }
  await loadOrders();
  renderDetail();
  busy = false;
  button.disabled = false;
}

function recordPayment(order, method, value, button, idValid, due) {
  const cash = method === 'CASH';
  const amount = cash ? Number(value) : due;
  if (cash && (value === '' || amount < due)) return say('Enter at least ₱' + due + '.', 'error');
  if (!cash && !confirm(`Was the ₱${due} payment received?`)) return;
  const body = { method, amount_received: amount };
  if (idValid !== null) body.discount_verified = idValid;   // only sent when an ID check was needed
  act(button, async () => {
    await api(`/api/v1/orders/${order.order_no}/payment`, 'PATCH', body);
    fresh[order.order_no] = await api('/api/v1/orders/' + order.order_no);  // receipt uses the saved order
    say(`${order.order_no} paid.`, 'ok');
  });
}

function cancelOrder(order, button) {
  if (!confirm('Cancel order ' + order.order_no + '?')) return;
  act(button, async () => {
    await api(`/api/v1/orders/${order.order_no}/cancel`, 'POST');
    say(order.order_no + ' cancelled.', 'ok');
  });
}

$('search').oninput = renderList;

// Menu and prices always come from the server, never typed into the app.
async function loadMenu() {
  try {
    menu = await api('/api/v1/menu');
    renderMenu();
  } catch (error) { showError(error); }
}

function renderMenu() {
  tabs('categories', ['All', ...new Set(menu.map(i => i.category))], category, name => { category = name; renderMenu(); });
  $('menu').replaceChildren(...menu.filter(i => category === 'All' || i.category === category).map(item => {
    const card = el('button', item.name, 'card');
    card.append(el('small', '₱' + item.price));
    card.onclick = () => changeCart(item.id, 1);
    return card;
  }));
}

function changeCart(id, step) {
  const quantity = Math.min(20, (cart[id] || 0) + step);
  if (quantity > 0) cart[id] = quantity; else delete cart[id];
  renderCart();
}

// The total here is a preview; the server calculates the real one.
function renderCart() {
  let total = 0;
  const rows = Object.entries(cart).map(([id, quantity]) => {
    const item = menu.find(i => i.id === id);
    total += item.price * quantity;
    const row = el('div', '', 'row');
    const minus = el('button', '−', 'tab');
    const plus = el('button', '+', 'tab');
    minus.onclick = () => changeCart(id, -1);
    plus.onclick = () => changeCart(id, 1);
    row.append(el('span', `${quantity} × ${item.name}`), minus, plus);
    return row;
  });
  $('cart').replaceChildren(...(rows.length ? [...rows, el('h3', 'Total: ₱' + money(total))] : [el('p', 'Cart is empty.')]));
}

$('create').onclick = () => {
  const items = Object.entries(cart).map(([id, quantity]) => ({ id, quantity }));
  if (!items.length) return say('Choose at least one item.', 'error');
  if (!orderType) return say('Choose Dine in or Take out.', 'error');
  act($('create'), async () => {
    const order = await api('/api/v1/orders', 'POST', { items, [ORDER_TYPE_FIELD]: orderType });
    rememberType(order, orderType);
    cart = {};
    orderType = null;
    renderOrderType();
    renderCart();
    selectedNo = order.order_no;
    filter = 'All';
    $('search').value = '';
    say(order.order_no + ' created. Record the payment.', 'ok');
  });
};

const typeBox = el('div', '', 'tabs');
typeBox.id = 'ordertype';
$('create').before(typeBox);
renderOrderType();

$('login').onsubmit = async event => {
  event.preventDefault();
  clearInterval(timer);
  staffKey = $('key').value.trim();
  staffName = $('name').value.trim();
  selectedNo = null;
  fresh = {};
  orders = [];
  cart = {};
  orderType = null;
  renderOrderType();
  renderCart();
  renderList();
  renderDetail();
  if (await loadOrders()) {
    $('login').hidden = true;
    $('shift').hidden = false;
    $('who').textContent = 'On shift: ' + (staffName || 'cashier');
    await loadMenu();
    say('Orders refresh every 4 seconds.');
    timer = setInterval(loadOrders, 4000);
  }
};

// Ending the shift wipes the key from memory and clears the screen.
$('end').onclick = () => {
  clearInterval(timer);
  staffKey = '';
  staffName = '';
  orders = [];
  fresh = {};
  menu = [];
  cart = {};
  selectedNo = null;
  $('key').value = '';
  $('login').hidden = false;
  $('shift').hidden = true;
  renderList();
  renderMenu();
  renderCart();
  renderDetail();
  say('Shift ended. The key was cleared.');
};

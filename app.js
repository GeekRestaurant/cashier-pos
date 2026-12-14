// The key stays in memory only: it is never saved or committed.
let staffKey = '';
let staffName = '';
let orders = [];
let selectedNo = null;
let busy = false;
let timer = null;

const $ = id => document.getElementById(id);
const say = text => { $('message').textContent = text; };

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
    throw error;
  }
  return json.data;
}

function showError(error) {
  console.error(error.code || error);
  say(error instanceof TypeError ? 'Cannot reach the server. Check that it is running.' : error.message);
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
const statusOf = no => { const o = find(no); return o ? o.payment_status : ''; };

function renderList() {
  const wanted = $('search').value.trim().toUpperCase();
  const shown = orders.filter(o => o.order_no.includes(wanted));
  $('list').replaceChildren(...shown.map(o => {
    const label = `${o.order_no}: ₱${o.total}, ${o.payment_status === 'PAID' ? 'paid' : 'to pay'}`;
    const button = el('button', label, o.order_no === selectedNo ? 'order selected' : 'order');
    button.onclick = () => { selectedNo = o.order_no; renderList(); renderDetail(); };
    return button;
  }));
  if (!shown.length) $('list').append(el('p', wanted ? 'No open order with that number.' : 'No open orders.'));
}

// Only redrawn on selection or status change, so typing is not erased by polling.
function renderDetail() {
  const box = $('detail');
  const order = find(selectedNo);
  box.dataset.status = order ? order.payment_status : '';
  if (!order) return box.replaceChildren(el('p', 'Select an order.'));

  const parts = [el('h2', 'Order ' + order.order_no)];
  order.items.forEach(i => parts.push(el('p', `${i.quantity} × ${i.name}: ₱${i.line_total}`)));
  parts.push(el('h3', 'Total: ₱' + order.total));

  if (order.payment_status === 'PENDING') {
    const input = el('input', '');
    input.type = 'number';
    input.min = 0;
    input.step = 'any';
    input.placeholder = 'Cash received';
    const pay = el('button', 'Record payment');
    pay.onclick = () => recordPayment(order, input.value, pay);
    parts.push(input, pay);
  } else if (order.payment) {
    parts.push(el('p', `Paid ₱${order.payment.amount_received}, change ₱${order.payment.change}`));
  }
  const cancel = el('button', 'Cancel order');
  cancel.onclick = () => cancelOrder(order, cancel);
  parts.push(el('p', ''), cancel);
  box.replaceChildren(...parts);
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

function recordPayment(order, value, button) {
  const amount = Number(value);
  if (value === '' || amount < order.total) return say('Enter at least ₱' + order.total + '.');
  act(button, async () => {
    await api(`/api/v1/orders/${order.order_no}/payment`, 'PATCH', { method: 'CASH', amount_received: amount });
    say(`${order.order_no} paid. Change: ₱${Math.round((amount - order.total) * 100) / 100}`);
  });
}

function cancelOrder(order, button) {
  if (!confirm('Cancel order ' + order.order_no + '?')) return;
  act(button, async () => {
    await api(`/api/v1/orders/${order.order_no}/cancel`, 'POST');
    say(order.order_no + ' cancelled.');
  });
}

$('search').oninput = renderList;

// Menu and prices always come from the server, never typed into the app.
async function loadMenu() {
  try {
    const menu = await api('/api/v1/menu');
    $('menu').replaceChildren(...menu.map(item => {
      const row = el('label', `${item.name} (₱${item.price})`);
      const quantity = el('input', '');
      Object.assign(quantity, { type: 'number', min: 0, max: 20, value: 0 });
      quantity.dataset.id = item.id;
      row.append(quantity);
      return row;
    }));
  } catch (error) { showError(error); }
}

$('create').onclick = () => {
  const inputs = [...$('menu').querySelectorAll('input')];
  const items = inputs.map(i => ({ id: i.dataset.id, quantity: Number(i.value) })).filter(i => i.quantity !== 0);
  if (!items.length) return say('Choose at least one item.');
  if (items.some(i => !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 20)) return say('Quantities must be whole numbers from 1 to 20.');
  act($('create'), async () => {
    const order = await api('/api/v1/orders', 'POST', { items });
    inputs.forEach(i => { i.value = 0; });
    selectedNo = order.order_no;
    $('search').value = '';
    say(order.order_no + ' created. Record the payment.');
  });
};

$('login').onsubmit = async event => {
  event.preventDefault();
  clearInterval(timer);
  staffKey = $('key').value.trim();
  staffName = $('name').value.trim();
  selectedNo = null;
  orders = [];
  renderList();
  renderDetail();
  if (await loadOrders()) {
    await loadMenu();
    say('Orders refresh every 4 seconds.');
    timer = setInterval(loadOrders, 4000);
  }
};

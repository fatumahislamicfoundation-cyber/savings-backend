const express = require('express');
const app = express();
app.use(express.json());

let users = {
  "user1": { balance: 0, phone: "0771234567" }
};
let transactions = [];

app.get('/', (req, res) => {
  res.send('Backend is working ✅ - Render');
});

app.post('/api/deposit', async (req, res) => {
  const { user_id, amount, phone } = req.body;
  const txn_id = "TXN-" + Date.now();
  transactions.push({ id: txn_id, user_id, amount, phone, type: 'deposit', status: 'PENDING' });
  try {
    const response = await fetch(process.env.MARZPAY_DEPOSIT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.MARZPAY_API_KEY}`
      },
      body: JSON.stringify({ amount: amount, phone: phone, reference: txn_id, callback_url: process.env.MARZPAY_WEBHOOK_URL })
    });
    const data = await response.json();
    res.json({ success: true, txn_id, message: "Check your phone for PIN prompt", marzpay: data });
  } catch (err) {
    res.json({ success: false, message: "MarzPay error" });
  }
});

app.post('/api/marzpay-webhook', (req, res) => {
  const { reference, status } = req.body;
  if (req.headers['x-marzpay-secret'] !== process.env.MARZPAY_WEBHOOK_SECRET) {
    return res.status(401).send("Invalid secret");
  }
  const txn = transactions.find(t => t.id === reference);
  if (!txn) return res.json({ ok: false });
  if (status === "SUCCESS" && txn.status === "PENDING") {
    txn.status = "SUCCESS";
    if (users[txn.user_id]) users[txn.user_id].balance += Number(txn.amount);
  }
  if (status === "FAILED") txn.status = "FAILED";
  res.json({ ok: true });
});

app.post('/api/withdraw', async (req, res) => {
  const { user_id, amount, phone, admin_approved } = req.body;
  if (!admin_approved) return res.json({ success: false, message: "Admin must approve first" });
  const user = users[user_id];
  if (!user || user.balance < amount) return res.json({ success: false, message: "Not enough balance" });
  user.balance -= amount;
  const txn_id = "TXN-" + Date.now();
  transactions.push({ id: txn_id, user_id, amount, phone, type: 'withdraw', status: 'PENDING' });
  try {
    const response = await fetch(process.env.MARZPAY_WITHDRAW_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.MARZPAY_API_KEY}`
      },
      body: JSON.stringify({ amount, phone, reference: txn_id })
    });
    const data = await response.json();
    res.json({ success: true, txn_id, message: "Withdrawal sent", marzpay: data });
  } catch (err) {
    user.balance += Number(amount);
    res.json({ success: false, message: "Payout failed, money refunded" });
  }
});

app.get('/api/balance/:user_id', (req, res) => {
  res.json(users[req.params.user_id] || { balance: 0 });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("Backend running on " + PORT));

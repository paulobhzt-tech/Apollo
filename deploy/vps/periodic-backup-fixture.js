// Fictitious, deterministic records for an exclusive MongoDB replica.
const run = process.env.APOLLO_FIXTURE_RUN;
const slot = Number(process.env.APOLLO_FIXTURE_SLOT);
if (!/^[a-f0-9]{32}$/.test(run) || !Number.isInteger(slot) || slot < 1 || slot > 32) {
  throw Error("Invalid backup fixture window");
}
const order = run + "-order";
const shift = run + "-shift";
const expected = {
  cash_sessions: [{_id: shift, id: shift, status: "closed"}],
  orders: [{
    _id: order, id: order, status: "pago", total: 25, cash_session_id: shift,
    payments: [{method: "pix", amount: 10}, {method: "dinheiro", amount: 15}],
  }],
  stock_moves: [{_id: run + "-stock", order_id: order, quantity: -2}],
  offline_table_receipts: [{_id: run + "-receipt", order_id: order}],
  kitchen_tickets: ["cozinha", "bar"].map(sector => ({
    _id: run + "-" + sector, order_id: order, sector, quantity: 1,
  })),
  backup_fixture_windows: Array.from({length: slot}, (_, i) => ({_id: i + 1, run})),
};

if (process.env.APOLLO_FIXTURE_ACTION === "write") {
  const session = db.getMongo().startSession();
  try {
    session.withTransaction(() => {
      const target = session.getDatabase(db.getName());
      if (slot === 1) {
        for (const [name, documents] of Object.entries(expected)) {
          target.getCollection(name).insertMany(documents);
        }
      } else {
        target.backup_fixture_windows.insertOne({_id: slot, run});
      }
    }, {writeConcern: {w: "majority"}});
  } finally {
    session.endSession();
  }
} else if (process.env.APOLLO_FIXTURE_ACTION === "verify") {
  const names = Object.keys(expected).sort();
  if (JSON.stringify(db.getCollectionNames().sort()) !== JSON.stringify(names)) {
    throw Error("Restored collection set differs");
  }
  const counts = {};
  for (const name of names) {
    const canonical = documents => documents.map(doc => EJSON.stringify(doc)).sort();
    const actual = db.getCollection(name).find().toArray();
    if (JSON.stringify(canonical(actual)) !== JSON.stringify(canonical(expected[name]))) {
      throw Error("Restored documents differ in " + name);
    }
    counts[name] = actual.length;
  }
  const recovered = db.orders.findOne({_id: order});
  const paid = recovered.payments.reduce((total, payment) => total + Math.round(payment.amount * 100), 0);
  const difference = Math.round(recovered.total * 100) - paid;
  if (difference !== 0) throw Error("Restored payment total differs");
  print(JSON.stringify({counts, paid_cents: paid, difference_cents: difference, slot, run}));
} else {
  throw Error("Invalid backup fixture action");
}

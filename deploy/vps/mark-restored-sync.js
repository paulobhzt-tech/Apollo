// Run on the isolated target, before admitting HTTP requests or starting queue workers.
const expected = process.env.APOLLO_RECOVERY_EXPECTED_SERVER;
const digest = process.env.APOLLO_RECOVERY_ARCHIVE_SHA256;
if (!expected || !/^[a-f0-9]{64}$/.test(digest ?? "")) {
  throw new Error("Informe a identidade esperada e o SHA-256 da cópia verificada.");
}
const identity = db.settings.findOne({_id: "sync_identity"});
if (identity?.server_id !== expected) {
  throw new Error("A identidade restaurada diverge da identidade esperada.");
}
const filter = {_id: "smart_sync_last_restore"};
const previous = db.settings.findOne(filter);
if (previous?.archive_sha256 !== digest || previous?.operation_ready !== true) {
  const epoch = previous?.archive_sha256 === digest ? previous.operation_epoch : ObjectId().toHexString();
  db.settings.updateOne(filter, {$set: {
    at: new Date(), archive_sha256: digest, operation_epoch: epoch, operation_ready: false,
  }}, {upsert: true});
  db.operation_receipts.updateMany({server_id: expected}, {$set: {epoch}});
  db.settings.updateOne({...filter, operation_epoch: epoch}, {$set: {operation_ready: true}});
}
print("SYNC_RECOVERY_EPOCH_READY");

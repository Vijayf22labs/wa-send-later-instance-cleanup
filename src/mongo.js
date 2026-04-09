const { MongoClient } = require("mongodb");

let client;

async function connectMongo({ mongoUri }) {
  if (client) return client;
  client = new MongoClient(mongoUri);
  await client.connect();
  return client;
}

async function closeMongo() {
  if (!client) return;
  await client.close();
  client = undefined;
}

module.exports = { connectMongo, closeMongo };


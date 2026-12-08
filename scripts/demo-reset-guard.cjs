// demo:reset wipes a database, so it may only ever point at the local demo one.
exports.assertDemoTarget = env => {
  if (env.NODE_ENV !== 'development') throw new Error('demo:reset requires NODE_ENV=development');
  if (!env.DATABASE_URL) throw new Error('demo:reset requires DATABASE_URL');
  const url = new URL(env.DATABASE_URL);
  if (url.hostname !== '127.0.0.1' || url.port !== '5434' || url.pathname !== '/timetable_admin') {
    throw new Error('demo:reset only targets 127.0.0.1:5434/timetable_admin');
  }
};

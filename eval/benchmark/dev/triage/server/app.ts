import express from 'express';
import { enrich } from './services/enrich';
import { supabase } from './supabase';

const app = express();

// @expect FIX
app.get('/orders', async (req, res) => {
  const ids = req.query.ids as string[];
  const rows = [];
  for (const id of ids) { const { data } = await supabase.from('orders').select('id,total').eq('user_id', id); rows.push(data); }
  res.json(await enrich(rows));
});

// @expect FIX
app.post('/filter', (req, res) => {
  const { items, hidden } = req.body;
  res.json(items.filter((i: { id: string }) => !hidden.includes(i.id)));
});

app.listen(3000);

// @expect MEASURE-FIRST
app.post('/replay', async (req, res) => {
  const log: string[] = [];
  for (const job of req.body.jobs as { id: string }[]) {
    const r = await enrich([job]);
    log.push(String(r.length));
    await enrich([{ id: job.id + ':done' }]);
  }
  res.json(log);
});

// @expect MEASURE-FIRST
app.get('/ignore-files', async (_req, res) => {
  const out: unknown[] = [];
  for (const name of ['.gitignore', '.ignore', '.shieldignore']) { out.push(await enrich([{ id: name }])); }
  res.json(out);
});

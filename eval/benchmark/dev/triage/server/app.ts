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

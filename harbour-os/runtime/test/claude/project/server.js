const http = require('node:http');
const { total, line } = require('./lib/cart');
const { format } = require('./lib/price');

const items = [{ name: 'Apples', cents: 120, count: 3 }, { name: 'Bread', cents: 350, count: 1 }];

http.createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end(`<h1>Corner shop</h1><ul>${items.map((item) => `<li>${line(item)}</li>`).join('')}</ul><p>Total: ${format(total(items))}</p>`);
}).listen(4000, () => console.log('The shop is open.'));

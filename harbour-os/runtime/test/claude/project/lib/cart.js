const { format } = require('./price');

exports.total = (items) => items.reduce((sum, item) => sum + item.cents * item.count, 0);
exports.line = (item) => `${item.count} x ${item.name}: ${format(item.cents * item.count)}`;

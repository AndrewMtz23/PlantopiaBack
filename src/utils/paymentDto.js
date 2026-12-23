const { paymentFields, paymentDto } = require('../modules/logistics/delivery.mts');
const prisma = require('../config/prisma');
const AppError = require('./AppError');

async function paymentDetail(paymentId, userId) {
  const payment = await prisma.tpagos.findFirst({
    where: { id: Number(paymentId), ...(userId && { pedido: { userId: Number(userId) } }) },
    select: paymentFields,
  });
  if (!payment) throw new AppError(404, 'NOT_FOUND', 'Pago no encontrado.');
  const { tventas: items, ...pago } = paymentDto(payment, Boolean(userId));
  return { pago, items };
}
module.exports = { paymentDetail };

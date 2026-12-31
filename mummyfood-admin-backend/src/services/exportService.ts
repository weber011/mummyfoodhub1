import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { AdminOrderStatus, OrderType } from '@prisma/client';
import { formatIstDateTime } from '../utils/ist';

export interface ExportOrderRow {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  orderCreatedAt: Date;
  orderType: OrderType;
  status: AdminOrderStatus;
  sector: string;
  deliveryAddress: string;
  directionFromKitchen: string;
  items: { title: string; quantity: number }[];
}

export async function generateOrdersExcelBuffer(
  orders: ExportOrderRow[],
  rangeLabel: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MummyFood Hub Admin';
  wb.created = new Date();

  const sheet = wb.addWorksheet('Orders Report');
  sheet.columns = [
    { header: 'Order ID', key: 'orderNumber', width: 22 },
    { header: 'Customer', key: 'customer', width: 26 },
    { header: 'Order Date (IST)', key: 'orderDate', width: 24 },
    { header: 'Order Type', key: 'orderType', width: 15 },
    { header: 'Items', key: 'items', width: 42 },
    { header: 'Order Status', key: 'status', width: 20 },
    { header: 'Delivery Location', key: 'location', width: 42 },
    { header: 'Direction', key: 'direction', width: 15 },
  ];

  sheet.getRow(1).font = { bold: true };

  for (const o of orders) {
    const itemsStr = o.items.map((i) => `${i.quantity} x ${i.title}`).join('; ');
    sheet.addRow({
      orderNumber: o.orderNumber,
      customer: `${o.customerName} (${o.customerPhone})`,
      orderDate: formatIstDateTime(o.orderCreatedAt),
      orderType: o.orderType === 'subscription' ? 'Subscription' : 'Regular',
      items: itemsStr,
      status: o.status,
      location: `${o.sector} — ${o.deliveryAddress}`,
      direction: o.directionFromKitchen,
    });
  }

  const summary = wb.addWorksheet('Summary');
  summary.addRow(['MummyFood Hub Order Report', rangeLabel]);
  summary.addRow(['Generated At (IST)', formatIstDateTime(new Date())]);
  summary.addRow(['Total Orders', orders.length]);
  summary.addRow(['Pending (NEW)', orders.filter((o) => o.status === 'NEW').length]);
  summary.addRow([
    'Accepted / In-Progress',
    orders.filter((o) => ['ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'].includes(o.status)).length,
  ]);
  summary.addRow(['Completed (DELIVERED)', orders.filter((o) => o.status === 'DELIVERED').length]);
  summary.addRow(['Rejected', orders.filter((o) => o.status === 'REJECTED').length]);
  summary.addRow(['Regular Orders', orders.filter((o) => o.orderType === 'regular').length]);
  summary.addRow(['Subscription Orders', orders.filter((o) => o.orderType === 'subscription').length]);

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function generateOrdersPdfBuffer(
  orders: ExportOrderRow[],
  rangeLabel: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(18).fillColor('#B83B17').text('MummyFood Hub — Order History Report');
    doc.fontSize(10).fillColor('#555555').text(`Period: ${rangeLabel} | Generated: ${formatIstDateTime(new Date())}`);
    doc.moveDown(0.8);

    const completed = orders.filter((o) => o.status === 'DELIVERED').length;
    const rejected = orders.filter((o) => o.status === 'REJECTED').length;
    const pending = orders.filter((o) => o.status === 'NEW').length;
    const subCount = orders.filter((o) => o.orderType === 'subscription').length;
    const regCount = orders.filter((o) => o.orderType === 'regular').length;

    doc
      .fontSize(11)
      .fillColor('#222222')
      .text(
        `Total: ${orders.length}   |   Completed: ${completed}   |   Pending: ${pending}   |   Rejected: ${rejected}   |   Regular: ${regCount}   |   Subscription: ${subCount}`
      );
    doc.moveDown(1);

    if (orders.length === 0) {
      doc.fontSize(11).fillColor('#666666').text('No orders recorded in PostgreSQL for this date range.');
    } else {
      for (const o of orders) {
        if (doc.y > 730) doc.addPage();
        const itemsStr = o.items.map((i) => `${i.quantity}x ${i.title}`).join(', ');
        doc.fontSize(10).fillColor('#111111').text(`${o.orderNumber}  •  ${o.status}  •  ${o.orderType.toUpperCase()}`, { continued: false });
        doc.fontSize(9).fillColor('#444444').text(`Customer: ${o.customerName} (${o.customerPhone})  |  Date: ${formatIstDateTime(o.orderCreatedAt)}`);
        doc.fontSize(9).fillColor('#333333').text(`Items: ${itemsStr}`);
        doc.fontSize(9).fillColor('#555555').text(`Location: ${o.sector} (${o.directionFromKitchen}) — ${o.deliveryAddress}`);
        doc.moveDown(0.5);
        doc.moveTo(36, doc.y).lineTo(558, doc.y).strokeColor('#E5DDD5').stroke();
        doc.moveDown(0.5);
      }
    }

    doc.end();
  });
}

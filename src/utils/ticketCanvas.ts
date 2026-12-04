import type { IssuedTicket } from '../types';
import { formatPkr } from './validation';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Renders a Pink & Beige SIBA IET KHP Event E-Ticket PNG via HTML5 Canvas
 * with high-contrast QR block for reliable gate check-in.
 */
export async function downloadETicketPng(
  ticket: IssuedTicket,
  meta: {
    eventTitle: string;
    eventCode: string;
    venue: string;
    hall: string;
    eventDate: string;
    eventTime: string;
    organizer: string;
    transactionId: string;
    farePkr: number;
  }
): Promise<void> {
  const width = 1040;
  const height = 520;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm beige background
  ctx.fillStyle = '#F6EBE1';
  ctx.fillRect(0, 0, width, height);

  // Inner porcelain ivory ticket card
  ctx.fillStyle = '#FFFDFB';
  ctx.fillRect(16, 16, width - 32, height - 32);

  // Dusty rose border
  ctx.strokeStyle = '#DF9FB5';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, width - 32, height - 32);

  // Top rose-pink to champagne-beige gradient header
  const grad = ctx.createLinearGradient(16, 16, width - 16, 108);
  grad.addColorStop(0, '#C83E70');
  grad.addColorStop(0.58, '#DF6891');
  grad.addColorStop(1, '#E6B196');
  ctx.fillStyle = grad;
  ctx.fillRect(16, 16, width - 32, 92);

  // Brand wordmark
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SIBA IET KHP — Event Portal', 44, 60);

  ctx.fillStyle = '#FFF4F7';
  ctx.font = '500 14px "DM Sans", system-ui, sans-serif';
  ctx.fillText('IBA Institute of Emerging Technologies, Khairpur · Official E-Ticket', 44, 86);

  // Ticket code on right
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFEAF0';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillText('REF / TICKET CODE', width - 44, 48);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 21px "JetBrains Mono", monospace';
  ctx.fillText(ticket.ticket_code, width - 44, 80);
  ctx.textAlign = 'left';

  // Perforated vertical divider before QR stub
  const stubX = 720;
  ctx.save();
  ctx.setLineDash([7, 6]);
  ctx.strokeStyle = '#DFC2B6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(stubX, 124);
  ctx.lineTo(stubX, height - 32);
  ctx.stroke();
  ctx.restore();

  // Event title & venue
  ctx.fillStyle = '#C83E70';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText(`${meta.eventCode}  ·  ${meta.organizer}`, 44, 148);

  ctx.fillStyle = '#2D1B24';
  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(meta.eventTitle.slice(0, 48), 44, 182);

  ctx.fillStyle = '#6E505B';
  ctx.font = '500 15px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`${meta.venue}  ·  ${meta.eventDate}, ${meta.eventTime}`, 44, 212);

  ctx.strokeStyle = '#EEDCD2';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(44, 232);
  ctx.lineTo(stubX - 28, 232);
  ctx.stroke();

  const drawField = (
    label: string,
    value: string,
    x: number,
    y: number,
    mono = false,
    accent = false
  ) => {
    ctx.fillStyle = '#8C6B77';
    ctx.font = '500 12px "DM Sans", system-ui, sans-serif';
    ctx.fillText(label, x, y);
    ctx.fillStyle = accent ? '#C83E70' : '#2D1B24';
    ctx.font = mono
      ? '600 16px "JetBrains Mono", monospace'
      : '600 16px "DM Sans", system-ui, sans-serif';
    ctx.fillText(value, x, y + 22);
  };

  drawField('Attendee Name', ticket.passenger_name, 44, 264);
  drawField('CMS ID (Primary Key)', ticket.passenger_cms_id, 320, 264, true, true);
  drawField('Age', `${ticket.passenger_age} yrs`, 560, 264, true);

  drawField('IBA University Email', ticket.passenger_email, 44, 332, true);
  drawField('Contact Number', ticket.contact_phone, 440, 332, true);

  drawField('Booking Ref', ticket.booking_ref, 44, 400, true);
  drawField('Seat & Section', `Seat ${ticket.seat_number} (${ticket.seat_preference})`, 240, 400, true, true);
  drawField('Pass Price', formatPkr(meta.farePkr), 560, 400, true);

  ctx.fillStyle = '#8C6B77';
  ctx.font = '400 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `Transaction: ${meta.transactionId}   ·   STATUS: CONFIRMED`,
    44,
    476
  );

  // Right stub: warm blush card with white QR box
  const qrBoxSize = 212;
  const qrX = stubX + (width - 16 - stubX - qrBoxSize) / 2;
  const qrY = 148;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX - 10, qrY - 10, qrBoxSize + 20, qrBoxSize + 20);
  ctx.strokeStyle = '#EAD7CB';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(qrX - 10, qrY - 10, qrBoxSize + 20, qrBoxSize + 20);

  if (ticket.qr_data_url) {
    try {
      const qrImg = await loadImage(ticket.qr_data_url);
      ctx.drawImage(qrImg, qrX, qrY, qrBoxSize, qrBoxSize);
    } catch {
      ctx.fillStyle = '#2D1B24';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText(ticket.ticket_code, qrX + 24, qrY + 112);
    }
  }

  ctx.textAlign = 'center';
  const centerStubX = stubX + (width - 16 - stubX) / 2;
  ctx.fillStyle = '#C83E70';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(`SEAT ${ticket.seat_number}`, centerStubX, 412);

  ctx.fillStyle = '#6E505B';
  ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Present QR & IBA Student Card', centerStubX, 440);
  ctx.fillText('at SIBA IET Khairpur Entry Desk', centerStubX, 460);

  const pngUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = pngUrl;
  link.download = `SIBA-IET-KHP-Ticket-${ticket.ticket_code}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

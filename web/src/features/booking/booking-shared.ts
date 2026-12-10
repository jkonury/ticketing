import { z } from 'zod';
import { MAX_SEATS_PER_BOOKING } from '@/lib/booking-contract';

export type Seat = {
  seatId: number;
  section: string;
  row: string;
  number: number;
  grade: string;
  price: number;
};
export const SEAT_LIMIT_MESSAGE = `최대 ${MAX_SEATS_PER_BOOKING}석까지 선택할 수 있어요.`;

export function seatName(seat: Seat) {
  return `${seat.section}구역 ${seat.row}열 ${seat.number}번`;
}

export type Schedule = {
  id: number;
  performanceTitle: string;
  startsAt: string;
  performance?: { id: number; venueName: string; posterUrl?: string | null };
};
export type Admission = { admissionToken: string; expiresAt: string };
export type AdmissionResetReason =
  'ADMISSION_TOKEN_INVALID' | 'ADMISSION_TOKEN_REQUIRED';
export type Booking = {
  bookingId: number;
  expiresAt: string;
  serverTime: string;
  totalAmount: number;
  seats: { seatId: number; label: string; price: number }[];
};

export const admissionSchema = z.object({
  admissionToken: z.string(),
  expiresAt: z.string(),
});
export const queueSchema = z.object({
  status: z.enum(['WAITING', 'ADMITTED', 'NOT_REQUIRED']),
  position: z.number().nullish(),
  admissionToken: z.string().nullish(),
  expiresAt: z.string().nullish(),
});
export const bookingSchema = z.object({ bookingId: z.int().positive() });
export const statusSchema = z.enum(['AVAILABLE', 'HELD', 'SOLD']);
export type SeatStatus = z.infer<typeof statusSchema>;
export const snapshotSchema = z.object({
  seats: z.array(z.object({ seatId: z.number(), status: statusSchema })),
});
export const changeSchema = z.object({
  seatIds: z.array(z.number()),
  status: statusSchema,
});

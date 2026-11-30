import { z } from 'zod';

export type Seat = {
  seatId: number;
  section: string;
  row: string;
  number: number;
  grade: string;
  price: number;
};
export const SEAT_LIMIT = 4;
export const SEAT_LIMIT_MESSAGE = '최대 4석까지 선택할 수 있어요.';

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
export const errorSchema = z.object({
  code: z.string(),
  seatIds: z.array(z.number()).optional(),
});
export const statusSchema = z.enum(['AVAILABLE', 'HELD', 'SOLD']);
export type SeatStatus = z.infer<typeof statusSchema>;
export const snapshotSchema = z.object({
  seats: z.array(z.object({ seatId: z.number(), status: statusSchema })),
});
export const changeSchema = z.object({
  seatIds: z.array(z.number()),
  status: statusSchema,
});

export async function call(path: string, method: string, body?: unknown) {
  const response = await fetch(path, {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
  });
  const data: unknown = response.status === 204 ? null : await response.json();
  if (!response.ok) throw errorSchema.parse(data);
  return data;
}
export function codeOf(error: unknown) {
  const result = errorSchema.safeParse(error);
  return result.success ? result.data.code : 'UNKNOWN';
}

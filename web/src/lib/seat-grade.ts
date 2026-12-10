const gradeOrder = new Intl.Collator('ko-KR');

// Tailwind가 클래스를 찾을 수 있도록 전체 이름을 그대로 적는다.
const gradeColors = [
  'bg-seat-grade-1 border-seat-grade-1-line',
  'bg-seat-grade-2 border-seat-grade-2-line',
  'bg-seat-grade-3 border-seat-grade-3-line',
  'bg-seat-grade-4 border-seat-grade-4-line',
  'bg-seat-grade-5 border-seat-grade-5-line',
];

export type SeatGradeColor = ReturnType<typeof seatGradeColors>[number];

/** 등급을 가격 내림차순(동가는 이름순)으로 정렬해 색 클래스를 배정한다. 팔레트가 모자라면 순환한다. */
export function seatGradeColors(seats: { grade: string; price: number }[]) {
  const prices = new Map(seats.map((seat) => [seat.grade, seat.price]));
  return [...prices]
    .sort(
      ([gradeA, priceA], [gradeB, priceB]) =>
        priceB - priceA || gradeOrder.compare(gradeA, gradeB),
    )
    .map(([grade, price], index) => ({
      grade,
      price,
      color: gradeColors[index % gradeColors.length],
    }));
}

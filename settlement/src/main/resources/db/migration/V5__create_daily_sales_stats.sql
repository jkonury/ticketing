CREATE TABLE settlement.daily_sales_stats (
    stats_date date NOT NULL,
    schedule_id bigint NOT NULL,
    performance_id bigint NOT NULL,
    organizer_id bigint NOT NULL,
    sale_count bigint NOT NULL,
    seat_count bigint NOT NULL,
    unknown_seat_sale_count bigint NOT NULL,
    sale_amount numeric NOT NULL,
    refund_count bigint NOT NULL,
    refund_amount numeric NOT NULL,
    net_amount numeric NOT NULL,
    calculated_at timestamptz NOT NULL,
    PRIMARY KEY (stats_date, schedule_id)
);

CREATE INDEX idx_daily_sales_stats_performance_date ON settlement.daily_sales_stats (performance_id, stats_date);

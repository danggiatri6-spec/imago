package billing

import "testing"

func TestBillableLIModes(t *testing.T) {
	readings := []int64{100, 300, 200}
	cases := []struct {
		name string
		mode BillingMode
		want int64
	}{
		{"settlement uses last snapshot", ModeSettlement, 200},
		{"peak uses highest snapshot", ModePeak, 300},
		{"average uses rounded mean", ModeAverage, 200},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := BillableLI(tc.mode, readings)
			if err != nil {
				t.Fatalf("BillableLI() error = %v", err)
			}
			if got != tc.want {
				t.Fatalf("BillableLI(%q) = %d want %d", tc.mode, got, tc.want)
			}
		})
	}
}

func TestBillableLIAverageRoundsHalfUp(t *testing.T) {
	got, err := BillableLI(ModeAverage, []int64{100, 101})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got != 101 {
		t.Fatalf("average(100,101) = %d want 101 (half up)", got)
	}
}

func TestBillableLIEmptyAndInvalid(t *testing.T) {
	for _, mode := range []BillingMode{ModeSettlement, ModePeak, ModeAverage} {
		got, err := BillableLI(mode, nil)
		if err != nil || got != 0 {
			t.Fatalf("BillableLI(%q, nil) = (%d, %v) want (0, nil)", mode, got, err)
		}
	}
	if _, err := BillableLI(ModeSettlement, []int64{10, -1}); err == nil {
		t.Fatal("negative occupancy must be rejected")
	}
	if _, err := BillableLI(BillingMode("unknown"), []int64{10}); err == nil {
		t.Fatal("unknown billing mode must be rejected")
	}
}

func TestEstimateUsesOccupancyAndConfiguredPrice(t *testing.T) {
	cfg := Config{
		Currency:        "usd",
		UnitPriceMicros: 500_000, // 0.50 USD per 1,000 LI
		UnitLI:          1_000,
		FreeAllowanceLI: 500,
		Mode:            ModeSettlement,
	}
	report, err := Estimate(cfg, []int64{4_000, 3_000})
	if err != nil {
		t.Fatalf("Estimate() error = %v", err)
	}
	if report.BillableLI != 3_000 {
		t.Fatalf("BillableLI = %d want 3000", report.BillableLI)
	}
	if report.ChargeableLI != 2_500 {
		t.Fatalf("ChargeableLI = %d want 2500", report.ChargeableLI)
	}
	// ceil(2500 * 500000 / 1000) = 1,250,000 micros = 1.25 USD
	if report.AmountMicros != 1_250_000 {
		t.Fatalf("AmountMicros = %d want 1250000", report.AmountMicros)
	}
	if report.Currency != "USD" {
		t.Fatalf("Currency = %q want USD", report.Currency)
	}
	if report.Readings != 2 {
		t.Fatalf("Readings = %d want 2", report.Readings)
	}
}

func TestEstimateRoundsPartialUnitUp(t *testing.T) {
	cfg := Config{Currency: "USD", UnitPriceMicros: 1_000_000, UnitLI: 1_000, Mode: ModePeak}
	report, err := Estimate(cfg, []int64{1, 1_001})
	if err != nil {
		t.Fatalf("Estimate() error = %v", err)
	}
	// ceil(1001 * 1000000 / 1000) = 1,001,000 micros
	if report.AmountMicros != 1_001_000 {
		t.Fatalf("AmountMicros = %d want 1001000", report.AmountMicros)
	}
}

func TestEstimateWithUnpricedConfigReportsZeroAmount(t *testing.T) {
	cfg := Config{Currency: "USD", UnitPriceMicros: 0, UnitLI: 1_000, FreeAllowanceLI: 0, Mode: ModeSettlement}
	report, err := Estimate(cfg, []int64{3_420})
	if err != nil {
		t.Fatalf("Estimate() error = %v", err)
	}
	if report.BillableLI != 3_420 || report.ChargeableLI != 3_420 || report.AmountMicros != 0 {
		t.Fatalf("unexpected unpriced report: %+v", report)
	}
}

func TestEstimateFreeAllowanceCoversOccupancy(t *testing.T) {
	cfg := Config{Currency: "USD", UnitPriceMicros: 1_000_000, UnitLI: 1_000, FreeAllowanceLI: 5_000, Mode: ModeSettlement}
	report, err := Estimate(cfg, []int64{3_420})
	if err != nil {
		t.Fatalf("Estimate() error = %v", err)
	}
	if report.ChargeableLI != 0 || report.AmountMicros != 0 {
		t.Fatalf("expected zero charge inside free allowance, got %+v", report)
	}
}

func TestConfigValidate(t *testing.T) {
	valid := Config{Currency: "USD", UnitPriceMicros: 100, UnitLI: 1000, Mode: ModeSettlement}
	if err := valid.Validate(); err != nil {
		t.Fatalf("valid config rejected: %v", err)
	}
	bad := []Config{
		{Currency: "US", UnitPriceMicros: 100, UnitLI: 1000, Mode: ModeSettlement},
		{Currency: "USD", UnitPriceMicros: -1, UnitLI: 1000, Mode: ModeSettlement},
		{Currency: "USD", UnitPriceMicros: 100, UnitLI: 0, Mode: ModeSettlement},
		{Currency: "USD", UnitPriceMicros: 100, UnitLI: 1000, FreeAllowanceLI: -1, Mode: ModeSettlement},
		{Currency: "USD", UnitPriceMicros: 100, UnitLI: 1000, Mode: BillingMode("capacity")},
	}
	for i, cfg := range bad {
		if err := cfg.Validate(); err == nil {
			t.Fatalf("bad config %d accepted: %+v", i, cfg)
		}
	}
}

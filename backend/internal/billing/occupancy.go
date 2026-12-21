package billing

import (
	"errors"
	"fmt"
	"math/big"
	"strings"
)

// BillingMode controls how the per-cycle billable occupancy (in SL Land
// Impact units) is derived from the recorded usage snapshots of a Space.
type BillingMode string

const (
	// ModeSettlement uses the last recorded li_used in the billing period.
	ModeSettlement BillingMode = "settlement"
	// ModePeak uses the highest li_used recorded in the billing period.
	ModePeak BillingMode = "peak"
	// ModeAverage uses the rounded mean li_used of the billing period.
	ModeAverage BillingMode = "average"
)

// Config describes the occupancy-based price. Prices and the payment provider
// are intentionally configuration values: no currency amount is hardcoded.
type Config struct {
	Currency        string
	UnitPriceMicros int64
	UnitLI          int64
	FreeAllowanceLI int64
	Mode            BillingMode
}

// Report is the billable occupancy result for one Space in one billing period.
type Report struct {
	Mode         BillingMode
	BillableLI   int64
	ChargeableLI int64
	AmountMicros int64
	Currency     string
	Readings     int
}

// Validate checks that a billing configuration can be used safely.
func (c Config) Validate() error {
	if c.UnitPriceMicros < 0 {
		return errors.New("unit price must not be negative")
	}
	if c.UnitLI <= 0 {
		return errors.New("unit LI must be positive")
	}
	if c.FreeAllowanceLI < 0 {
		return errors.New("free allowance must not be negative")
	}
	if len(strings.TrimSpace(c.Currency)) != 3 {
		return errors.New("currency must be a 3-letter ISO code")
	}
	switch c.Mode {
	case ModeSettlement, ModePeak, ModeAverage:
	default:
		return fmt.Errorf("unsupported billing mode %q", c.Mode)
	}
	return nil
}

// BillableLI derives the billable occupancy from recorded li_used snapshots.
// An empty period always bills 0 LI.
func BillableLI(mode BillingMode, readings []int64) (int64, error) {
	for _, value := range readings {
		if value < 0 {
			return 0, errors.New("occupancy must not be negative")
		}
	}
	switch mode {
	case ModeSettlement:
		if len(readings) == 0 {
			return 0, nil
		}
		return readings[len(readings)-1], nil
	case ModePeak:
		var peak int64
		for _, value := range readings {
			if value > peak {
				peak = value
			}
		}
		return peak, nil
	case ModeAverage:
		if len(readings) == 0 {
			return 0, nil
		}
		var sum int64
		for _, value := range readings {
			sum += value
		}
		n := int64(len(readings))
		// Round half up so a fractional average LI is not silently dropped.
		return (sum + n/2) / n, nil
	default:
		return 0, fmt.Errorf("unsupported billing mode %q", mode)
	}
}

// ChargeableLI subtracts the configured free allowance from billable occupancy.
func ChargeableLI(billable, freeAllowance int64) int64 {
	if billable <= freeAllowance {
		return 0
	}
	return billable - freeAllowance
}

// Estimate computes the occupancy charge in micros of the configured currency:
//
//	amount = ceil(chargeableLI * UnitPriceMicros / UnitLI)
//
// UnitPriceMicros is the price per UnitLI (for example, per 1,000 LI).
// When UnitPriceMicros is 0 (pricing not decided yet) the amount is 0 while
// occupancy and chargeable LI are still reported.
func Estimate(cfg Config, readings []int64) (Report, error) {
	if err := cfg.Validate(); err != nil {
		return Report{}, err
	}
	billable, err := BillableLI(cfg.Mode, readings)
	if err != nil {
		return Report{}, err
	}
	chargeable := ChargeableLI(billable, cfg.FreeAllowanceLI)
	var amount int64
	if chargeable > 0 && cfg.UnitPriceMicros > 0 {
		// Occupancy values are bounded (LI) and prices are in micros, so the
		// intermediate product stays far below int64 limits.
		amount = ceilMulDiv(chargeable, cfg.UnitPriceMicros, cfg.UnitLI)
	}
	return Report{
		Mode:         cfg.Mode,
		BillableLI:   billable,
		ChargeableLI: chargeable,
		AmountMicros: amount,
		Currency:     strings.ToUpper(strings.TrimSpace(cfg.Currency)),
		Readings:     len(readings),
	}, nil
}

func ceilMulDiv(a, b, c int64) int64 {
	if a <= 0 || b <= 0 || c <= 0 {
		return 0
	}
	// Use big.Int to avoid silent int64 overflow for large occupancy/price inputs.
	prod := new(big.Int).Mul(big.NewInt(a), big.NewInt(b))
	denom := big.NewInt(c)
	prod.Add(prod, new(big.Int).Sub(denom, big.NewInt(1)))
	prod.Quo(prod, denom)
	if !prod.IsInt64() {
		return 1<<63 - 1
	}
	return prod.Int64()
}

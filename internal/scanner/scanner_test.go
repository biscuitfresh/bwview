package scanner

import (
	"path/filepath"
	"testing"
)

func TestScanSampleWorkspace(t *testing.T) {
	sample := filepath.Join("..", "..", "samples", "workspace")
	res, err := ScanWorkspace(sample)
	if err != nil {
		t.Fatalf("ScanWorkspace failed: %v", err)
	}
	if len(res.Files) < 15 {
		t.Fatalf("expected at least 15 relevant BW files, got %d", len(res.Files))
	}
	if _, ok := res.Files["OrderManagement.module/Processes/orders/core/ProcessOrder.bwp"]; !ok {
		t.Fatalf("missing ProcessOrder.bwp in scanned files")
	}
	if _, ok := res.Files["Common.sharedmodule/META-INF/MANIFEST.MF"]; !ok {
		t.Fatalf("missing Common.sharedmodule MANIFEST.MF")
	}
}

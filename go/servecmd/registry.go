package servecmd

import (
	"context"
	"log"
	"os"
)

// RegistryCmd is the flags of `uireg-registry`: [ServeCmd]'s, minus
// `--host-package`. docs/features/007-registry-service prd section 1
// holds the cut: a deployed registry scaffolds nothing and teaches
// nothing, so the scaffold's flag and the tutorial are not on board.
// The loopback refusal is [checkAddr], unchanged.
type RegistryCmd struct {
	Flags `opts:"mode=embedded"`
}

// NewRegistryCmd carries the defaults, which are [NewServeCmd]'s.
func NewRegistryCmd() *RegistryCmd {
	return &RegistryCmd{
		Flags: defaultFlags(),
	}
}

// Run serves until the process is interrupted.
func (c *RegistryCmd) Run() error {
	return c.run(context.Background(), log.New(os.Stderr, "", log.LstdFlags), nil)
}

// run is Run with its context, its log and a channel that takes the
// address once the listener is up. A test drives this one.
func (c *RegistryCmd) run(ctx context.Context, logger *log.Logger, ready chan<- string) error {
	return c.Flags.run(ctx, logger, ready, assembly{
		name: "uireg-registry",
		bin:  "uireg-registry",
	})
}

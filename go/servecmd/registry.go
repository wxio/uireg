package servecmd

import (
	"context"
	"log"
	"os"
)

// RegistryCmd is the flags of `uireg-registry`: [ServeCmd]'s, minus
// `--host-package`, plus the three of [TLSFlags].
// docs/features/007-registry-service prd section 1 holds the cut: a
// deployed registry scaffolds nothing and teaches nothing, so the
// scaffold's flag and the tutorial are not on board. The loopback
// refusal is [checkAddr], unchanged: TLS is privacy on the wire, not
// auth.
type RegistryCmd struct {
	Flags    `opts:"mode=embedded"`
	TLSFlags `opts:"mode=embedded"`
}

// NewRegistryCmd carries the defaults, which are [NewServeCmd]'s. The
// TLS default is the generated pair: every field of [TLSFlags] empty.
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
//
// The TLS flags are checked here, before the shared run: a refused mix
// opens no store and takes no port. `--http` hands the shared run no
// setup, which is plain HTTP, as `uireg serve` always is.
func (c *RegistryCmd) run(ctx context.Context, logger *log.Logger, ready chan<- string) error {
	var (
		asm = assembly{
			name: "uireg-registry",
			bin:  "uireg-registry",
		}
		err error
	)
	if err = c.TLSFlags.check(); err != nil {
		return err
	}
	if c.HTTP {
		logger.Printf("plain HTTP: --http; a terminating proxy ends the TLS")
	} else {
		asm.tls = c.TLSFlags.setup
	}
	return c.Flags.run(ctx, logger, ready, asm)
}

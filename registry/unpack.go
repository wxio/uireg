package registry

import (
	"archive/tar"
	"compress/gzip"
	"errors"
	"fmt"
	"io"
	"path"
	"strings"
)

// Limits caps what [Unpack] reads out of one package.
// docs/features/071-spike-uireg prd section 13.7 names each: the total
// it reads, the size of one member, and the count of members.
//
// The caps are on the **decompressed** bytes. A gzip of one million
// zeros is a few kilobytes, so a cap on the body is not a cap on the
// tar, and the two are separate numbers for that reason.
type Limits struct {
	// MaxTotal is the bytes Unpack reads out of the gzip stream, over
	// every member. The tar reader never sees more, however small the
	// compressed bytes were, which is the cap on a decompression bomb.
	MaxTotal int64
	// MaxMember is the bytes of one member.
	MaxMember int64
	// MaxMembers is the count of members a package may hold. A package
	// of a million empty files costs almost no bytes and still costs
	// the memory of a million map entries.
	MaxMembers int
}

// DefaultMaxUpload is the bytes POST /v1/publish reads from a body,
// docs/features/071-spike-uireg prd section 13.7, and the cap `uireg
// fetch --file` reads a local package with. It lives here, beside
// [LimitsFor], so a client-only command does not import the HTTP
// server for one number (docs/features/011-cli prd section 2).
const DefaultMaxUpload = 8 << 20

// LimitsFor is the caps that go with one upload cap. A package of real
// text — one ES module, a stylesheet and a few ADL files — gzips to
// about a quarter of its size, so eight times the upload cap is a
// generous total and a ratio past it is a bomb.
func LimitsFor(maxUpload int64) Limits {
	return Limits{
		MaxTotal:   8 * maxUpload,
		MaxMember:  4 * maxUpload,
		MaxMembers: 64,
	}
}

// errTotal is the read error of a stream past Limits.MaxTotal. The tar
// reader passes it on as a read error, and [Unpack] names the cap: a
// stream cut by a plain [io.LimitReader] reads as "unexpected EOF",
// which says nothing about why.
var errTotal = errors.New("the package reads past the registry's total")

// capReader refuses to read past a cap. It is the backstop under the
// byte count Unpack keeps: the count gives the exact refusal, and this
// one stops a stream that never ends.
type capReader struct {
	r    io.Reader
	left int64
}

// Read reads at most the bytes left, and answers errTotal past them.
func (c *capReader) Read(p []byte) (int, error) {
	var (
		n   int
		err error
	)
	if c.left <= 0 {
		return 0, errTotal
	}
	if int64(len(p)) > c.left {
		p = p[:c.left]
	}
	n, err = c.r.Read(p)
	c.left -= int64(n)
	return n, err
}

// Unpack reads one gzipped tar and answers its members, by path. It
// writes nothing: the caller decides where the bytes go, so the publish
// route puts them in a store, `uireg fetch` puts them in a directory,
// and [DynStore.Add] holds them in memory, through this one reader and
// one set of guards.
//
// Every refusal of prd section 13.7 is here:
//
//   - a member whose path is absolute, holds `..`, or is not already
//     clean;
//   - a member that is a link, a device or a pipe;
//   - a member past Limits.MaxMember, by its header or by its bytes;
//   - a package past Limits.MaxTotal or Limits.MaxMembers.
//
// A directory member carries no bytes and is stepped over. A member
// named twice is refused, so the answer does not depend on the order
// the archive was written in.
func Unpack(r io.Reader, lim Limits) (map[string][]byte, error) {
	var (
		out   = map[string][]byte{}
		gz    *gzip.Reader
		tr    *tar.Reader
		h     *tar.Header
		data  []byte
		name  string
		total int64
		ok    bool
		err   error
	)
	if lim.MaxTotal <= 0 || lim.MaxMember <= 0 || lim.MaxMembers <= 0 {
		return nil, fmt.Errorf("the unpack limits are not set: %+v", lim)
	}
	if gz, err = gzip.NewReader(r); err != nil {
		return nil, fmt.Errorf("the package is not a gzip stream: %w", err)
	}
	defer gz.Close()
	// The cap on the decompressed stream, with room for the tar's own
	// headers and padding: 512 bytes a member, and four more blocks for
	// the trailer. The byte count below is the cap on the members
	// themselves, and gives the refusal its number.
	tr = tar.NewReader(&capReader{
		r:    gz,
		left: lim.MaxTotal + 512*int64(lim.MaxMembers+4),
	})
	for {
		if h, err = tr.Next(); err != nil {
			if errors.Is(err, io.EOF) {
				break
			}
			if errors.Is(err, errTotal) {
				return nil, pastTotal(lim)
			}
			return nil, fmt.Errorf("reading the package: %w", err)
		}
		if name, err = memberName(h); err != nil {
			return nil, err
		}
		if name == "" {
			// A directory. It carries no bytes.
			continue
		}
		if len(out) >= lim.MaxMembers {
			return nil, fmt.Errorf(
				"the package holds more than the %d members the registry reads",
				lim.MaxMembers,
			)
		}
		if h.Size > lim.MaxMember {
			return nil, fmt.Errorf(
				"the member %q says it is %d bytes, past the %d the registry reads",
				name, h.Size, lim.MaxMember,
			)
		}
		// The header is the publisher's word. Read with a cap of its
		// own, so a header that lies is refused by the bytes.
		if data, err = io.ReadAll(io.LimitReader(tr, lim.MaxMember+1)); err != nil {
			if errors.Is(err, errTotal) {
				return nil, pastTotal(lim)
			}
			return nil, fmt.Errorf("reading the member %q: %w", name, err)
		}
		if int64(len(data)) > lim.MaxMember {
			return nil, fmt.Errorf(
				"the member %q is past the %d bytes the registry reads",
				name, lim.MaxMember,
			)
		}
		total += int64(len(data))
		if total > lim.MaxTotal {
			return nil, pastTotal(lim)
		}
		if _, ok = out[name]; ok {
			return nil, fmt.Errorf("the package holds the member %q twice", name)
		}
		out[name] = data
	}
	return out, nil
}

// pastTotal is the one refusal of a package past the total, from either
// place it is found: the byte count, or the reader under the tar.
func pastTotal(lim Limits) error {
	return fmt.Errorf(
		"the package is past the %d bytes the registry reads",
		lim.MaxTotal,
	)
}

// memberName is one member's path, checked. It answers an empty name
// for a directory, which carries no bytes.
//
// The checks are prd section 13.7's first bullet. `uireg fetch` joins
// the name onto a directory on the user's machine, so a name that is
// absolute or climbs with `..` writes outside it, and a link points
// wherever its target says.
func memberName(h *tar.Header) (string, error) {
	var (
		name = h.Name
		err  error
	)
	switch h.Typeflag {
	case tar.TypeDir:
		return "", nil
	case tar.TypeReg:
	default:
		return "", fmt.Errorf(
			"the member %q is %s, and a package holds files alone",
			name, typeOf(h.Typeflag),
		)
	}
	if err = CheckPath(name); err != nil {
		return "", err
	}
	return name, nil
}

// CheckPath refuses a member's path that must not be joined onto a
// directory, prd section 13.7. [Unpack] calls it for every member of a
// package, and `uireg pack` and `uireg fetch` call it for every member
// a manifest names, so a publisher, the registry and a fetch read one
// set of rules.
//
// A path is relative, clean, holds no `..` and no empty part, and holds
// no backslash, which is a separator on another system. A directory's
// own name is not such a path: Unpack answers a directory before it
// comes here.
func CheckPath(name string) error {
	if name == "" {
		return fmt.Errorf("a member of the package has an empty path")
	}
	if strings.HasPrefix(name, "/") || path.IsAbs(name) {
		return fmt.Errorf("the member %q is an absolute path", name)
	}
	if strings.Contains(name, `\`) {
		return fmt.Errorf("the member %q holds a backslash, which is a separator elsewhere", name)
	}
	for _, part := range strings.Split(name, "/") {
		switch part {
		case "..":
			return fmt.Errorf("the member %q climbs out of the package with ..", name)
		case "", ".":
			return fmt.Errorf("the member %q has an empty path part", name)
		}
	}
	if path.Clean(name) != name {
		return fmt.Errorf("the member %q is not a clean path; %q is", name, path.Clean(name))
	}
	return nil
}

// typeOf names a tar member's type, for the refusal above. A link is
// the one the vulnerability list names, so it reads as a link and not
// as a number.
func typeOf(flag byte) string {
	switch flag {
	case tar.TypeLink:
		return "a hard link"
	case tar.TypeSymlink:
		return "a symbolic link"
	case tar.TypeChar:
		return "a character device"
	case tar.TypeBlock:
		return "a block device"
	case tar.TypeFifo:
		return "a pipe"
	}
	return fmt.Sprintf("a member of tar type %q", string(rune(flag)))
}

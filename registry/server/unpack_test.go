package server

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/wxio/uireg/registry"
	"github.com/wxio/uireg/registry/store"
)

// smallLimits are the caps a case trips on purpose. The numbers are
// small so a bomb is a kilobyte of zeros and not a megabyte: the cap is
// what is under test, not the size.
var smallLimits = registry.Limits{
	MaxTotal:   4096,
	MaxMember:  2048,
	MaxMembers: 8,
}

// oneMember writes a gzipped tar of one member, with the header given.
// A case sets the header's name and type, which is the part each of
// them refuses.
func oneMember(t *testing.T, h *tar.Header, body []byte) []byte {
	t.Helper()
	var (
		buf bytes.Buffer
		gz  = gzip.NewWriter(&buf)
		tw  = tar.NewWriter(gz)
		err error
	)
	h.Size = int64(len(body))
	if h.Mode == 0 {
		h.Mode = 0o644
	}
	if err = tw.WriteHeader(h); err != nil {
		t.Fatalf("tar header: %v", err)
	}
	if len(body) > 0 {
		if _, err = tw.Write(body); err != nil {
			t.Fatalf("tar body: %v", err)
		}
	}
	if err = tw.Close(); err != nil {
		t.Fatalf("tar close: %v", err)
	}
	if err = gz.Close(); err != nil {
		t.Fatalf("gzip close: %v", err)
	}
	return buf.Bytes()
}

// noise is n bytes that gzip cannot make smaller, from a generator with
// a fixed seed, so a case that needs an incompressible body reads the
// same bytes twice.
func noise(n int) []byte {
	var (
		out   = make([]byte, n)
		state = uint64(0x9e3779b97f4a7c15)
	)
	for i := range out {
		state ^= state << 13
		state ^= state >> 7
		state ^= state << 17
		out[i] = byte(state >> 24)
	}
	return out
}

// assertNothingWritten is the second half of every case below: the
// refusal answered a status, and the registry's tree is as empty as it
// was. A refusal that wrote a blob first is a refusal that happened too
// late.
func assertNothingWritten(t *testing.T, st *store.Store, root string) {
	t.Helper()
	var (
		found []string
		err   error
	)
	if len(indexOf(t, st)) != 0 {
		t.Errorf("the index holds %d components, want none", len(indexOf(t, st)))
	}
	if len(bindingsOf(t, st)) != 0 {
		t.Errorf("the store holds %d bindings, want none", len(bindingsOf(t, st)))
	}
	// Every file the store writes is under blobs/ or c/. index.json is
	// the one file Open writes on a fresh root, so it is not a write a
	// refusal made.
	for _, dir := range []string{"blobs", "c"} {
		if err = filepath.WalkDir(filepath.Join(root, dir), func(p string, d os.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if !d.IsDir() {
				found = append(found, p)
			}
			return nil
		}); err != nil {
			t.Fatalf("walking %s: %v", dir, err)
		}
	}
	if len(found) != 0 {
		t.Errorf("the refusal wrote %v", found)
	}
	// Nothing climbed out of the root either.
	if _, err = os.Stat(filepath.Join(root, "..", "x")); err == nil {
		t.Errorf("a member wrote %s", filepath.Join(root, "..", "x"))
	}
}

// TestPublishRefusesAPathTraversal is prd section 13.7's first bullet.
// A member named ../../etc/x writes outside the root, so the unpack
// refuses it before any member is kept.
func TestPublishRefusesAPathTraversal(t *testing.T) {
	var (
		h, st, root = newServer(t, Config{})
		w           *httptest.ResponseRecorder
	)
	for _, c := range []struct {
		name   string
		member string
		// want is what the refusal says, so each case refuses for the
		// reason it was written for and not for another.
		want string
	}{
		{name: "the climb", member: "../../etc/x", want: "climbs out of the package with .."},
		{name: "a climb inside the path", member: "a/../../x", want: "climbs out of the package with .."},
		{name: "the absolute path", member: "/etc/x", want: "is an absolute path"},
		{name: "the unclean path", member: "./component.js", want: "has an empty path part"},
		{name: "the backslash", member: `..\x`, want: "holds a backslash"},
	} {
		t.Run(c.name, func(t *testing.T) {
			w = publish(t, h, oneMember(t, &tar.Header{
				Name:     c.member,
				Typeflag: tar.TypeReg,
			}, []byte("x")), http.StatusBadRequest)
			if !strings.Contains(w.Body.String(), c.want) {
				t.Errorf("the refusal reads %q, want it to say %q", w.Body.String(), c.want)
			}
			assertNothingWritten(t, st, root)
		})
	}
}

// TestPublishRefusesALink is prd section 13.7: a link points wherever
// its target says, and `uireg fetch` would follow it on the user's
// machine.
func TestPublishRefusesALink(t *testing.T) {
	var (
		h, st, root = newServer(t, Config{})
		w           *httptest.ResponseRecorder
	)
	for _, c := range []struct {
		name string
		flag byte
		want string
	}{
		{name: "the symbolic link", flag: tar.TypeSymlink, want: "a symbolic link"},
		{name: "the hard link", flag: tar.TypeLink, want: "a hard link"},
		{name: "the pipe", flag: tar.TypeFifo, want: "a pipe"},
	} {
		t.Run(c.name, func(t *testing.T) {
			w = publish(t, h, oneMember(t, &tar.Header{
				Name:     "component.js",
				Linkname: "/etc/passwd",
				Typeflag: c.flag,
			}, nil), http.StatusBadRequest)
			if !strings.Contains(w.Body.String(), c.want) {
				t.Errorf("the refusal reads %q, want it to name %q", w.Body.String(), c.want)
			}
			assertNothingWritten(t, st, root)
		})
	}
}

// TestPublishRefusesADecompressionBomb is prd section 13.7's second
// bullet. Each case is a few hundred compressed bytes and refuses on a
// different cap.
func TestPublishRefusesADecompressionBomb(t *testing.T) {
	var (
		h, st, root = newServer(t, Config{
			Limits: smallLimits,
		})
		w *httptest.ResponseRecorder
	)
	t.Run("one member past the per-member cap", func(t *testing.T) {
		w = publish(t, h, oneMember(t, &tar.Header{
			Name:     "component.js",
			Typeflag: tar.TypeReg,
		}, bytes.Repeat([]byte{0}, int(smallLimits.MaxMember)+1)), http.StatusBadRequest)
		if !strings.Contains(w.Body.String(), "past the 2048 the registry reads") {
			t.Errorf("the refusal reads %q", w.Body.String())
		}
		assertNothingWritten(t, st, root)
	})
	t.Run("the members together past the total", func(t *testing.T) {
		var members = map[string][]byte{}
		for _, name := range []string{"a.adl", "b.adl", "c.adl"} {
			members[name] = bytes.Repeat([]byte{0}, int(smallLimits.MaxMember))
		}
		w = publish(t, h, tarball(t, members), http.StatusBadRequest)
		if !strings.Contains(w.Body.String(), "past the 4096 bytes") {
			t.Errorf("the refusal reads %q", w.Body.String())
		}
		assertNothingWritten(t, st, root)
	})
	t.Run("more members than the cap", func(t *testing.T) {
		var members = map[string][]byte{}
		for _, name := range []string{"a", "b", "c", "d", "e", "f", "g", "h", "i"} {
			members[name+".adl"] = []byte("x")
		}
		w = publish(t, h, tarball(t, members), http.StatusBadRequest)
		if !strings.Contains(w.Body.String(), "more than the 8 members") {
			t.Errorf("the refusal reads %q", w.Body.String())
		}
		assertNothingWritten(t, st, root)
	})
	t.Run("a header that lies about its size", func(t *testing.T) {
		// tar refuses to write more bytes than the header says, so the
		// cap on the bytes read is tested through Unpack itself.
		var (
			body = bytes.Repeat([]byte{0}, int(smallLimits.MaxMember)+1)
			out  map[string][]byte
			err  error
		)
		if out, err = registry.Unpack(bytes.NewReader(oneMember(t, &tar.Header{
			Name:     "component.js",
			Typeflag: tar.TypeReg,
		}, body)), smallLimits); err == nil {
			t.Fatalf("Unpack took %d members, want a refusal", len(out))
		}
	})
}

// TestPublishRefusesAnOversizeBody is prd section 13.7's third bullet:
// --max-upload, on the compressed bytes, before the unpack reads any of
// them.
func TestPublishRefusesAnOversizeBody(t *testing.T) {
	var (
		h, st, root = newServer(t, Config{
			MaxUpload: 512,
			// The unpack's own caps are the usual ones, so the refusal
			// can only be the body's cap and not a member's.
			Limits: registry.LimitsFor(DefaultMaxUpload),
		})
		w *httptest.ResponseRecorder
	)
	// Noise, so gzip cannot take the body under the cap: the point of
	// this case is the body's own size, and not the unpack's caps.
	w = publish(t, h, oneMember(t, &tar.Header{
		Name:     "component.js",
		Typeflag: tar.TypeReg,
	}, noise(4096)), http.StatusRequestEntityTooLarge)
	if !strings.Contains(w.Body.String(), "--max-upload") {
		t.Errorf("the refusal does not name the flag: %s", w.Body.String())
	}
	assertNothingWritten(t, st, root)
}

// TestPublishRefusesWhatIsNotAPackage covers the two shapes that are
// not a gzipped tar at all.
func TestPublishRefusesWhatIsNotAPackage(t *testing.T) {
	var (
		h, st, root = newServer(t, Config{})
	)
	publish(t, h, []byte("not a gzip stream"), http.StatusBadRequest)
	publish(t, h, nil, http.StatusBadRequest)
	assertNothingWritten(t, st, root)
}

// TestUnpackTakesAGoodPackage is the other half: the guards refuse what
// they must and take what they must, directories stepped over.
func TestUnpackTakesAGoodPackage(t *testing.T) {
	var (
		buf  bytes.Buffer
		gz   = gzip.NewWriter(&buf)
		tw   = tar.NewWriter(gz)
		out  map[string][]byte
		want = map[string]string{
			"manifest.json":        `{"name":"x"}`,
			"component.js":         "export default {}",
			"adl/ui_cust_comp.adl": theAdl,
		}
		err error
	)
	if err = tw.WriteHeader(&tar.Header{
		Name:     "adl",
		Mode:     0o755,
		Typeflag: tar.TypeDir,
	}); err != nil {
		t.Fatalf("tar header: %v", err)
	}
	for _, name := range []string{"manifest.json", "component.js", "adl/ui_cust_comp.adl"} {
		if err = tw.WriteHeader(&tar.Header{
			Name:     name,
			Mode:     0o644,
			Size:     int64(len(want[name])),
			Typeflag: tar.TypeReg,
		}); err != nil {
			t.Fatalf("tar header %q: %v", name, err)
		}
		if _, err = tw.Write([]byte(want[name])); err != nil {
			t.Fatalf("tar body %q: %v", name, err)
		}
	}
	if err = tw.Close(); err != nil {
		t.Fatalf("tar close: %v", err)
	}
	if err = gz.Close(); err != nil {
		t.Fatalf("gzip close: %v", err)
	}
	if out, err = registry.Unpack(bytes.NewReader(buf.Bytes()), registry.LimitsFor(DefaultMaxUpload)); err != nil {
		t.Fatalf("Unpack: %v", err)
	}
	if len(out) != len(want) {
		t.Fatalf("Unpack took %d members, want %d", len(out), len(want))
	}
	for name, body := range want {
		if string(out[name]) != body {
			t.Errorf("the member %q reads %q", name, string(out[name]))
		}
	}
}

// TestUnpackRefusesAMemberTwice keeps the answer from depending on the
// order the archive was written in.
func TestUnpackRefusesAMemberTwice(t *testing.T) {
	var (
		buf bytes.Buffer
		gz  = gzip.NewWriter(&buf)
		tw  = tar.NewWriter(gz)
		err error
	)
	for i := 0; i < 2; i++ {
		if err = tw.WriteHeader(&tar.Header{
			Name:     "component.js",
			Mode:     0o644,
			Size:     1,
			Typeflag: tar.TypeReg,
		}); err != nil {
			t.Fatalf("tar header: %v", err)
		}
		if _, err = tw.Write([]byte("x")); err != nil {
			t.Fatalf("tar body: %v", err)
		}
	}
	if err = tw.Close(); err != nil {
		t.Fatalf("tar close: %v", err)
	}
	if err = gz.Close(); err != nil {
		t.Fatalf("gzip close: %v", err)
	}
	if _, err = registry.Unpack(bytes.NewReader(buf.Bytes()), registry.LimitsFor(DefaultMaxUpload)); err == nil {
		t.Fatal("Unpack took a member twice, want a refusal")
	}
}

// TestUnpackRefusesLimitsThatAreNotSet is the guard on the guard: a
// caller that forgets the caps gets a refusal, not an unbounded read.
func TestUnpackRefusesLimitsThatAreNotSet(t *testing.T) {
	var (
		body = oneMember(t, &tar.Header{
			Name:     "component.js",
			Typeflag: tar.TypeReg,
		}, []byte("x"))
		err error
	)
	if _, err = registry.Unpack(bytes.NewReader(body), registry.Limits{}); err == nil {
		t.Fatal("Unpack with no limits read the package, want a refusal")
	}
}

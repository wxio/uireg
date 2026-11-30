// Package feedback reads and writes a feedback recording, and names
// the directory a report is written into. The shape is the ADL module
// adl/feedback.adl, generated to uireg/adl/feedback;
// docs/features/004-feedback-recording/prd.md sections 5 and 7.1 are
// the design.
//
// The ADL package is imported as adlfb, because this package has the
// name the generated one has. The values here are that package's; the
// functions are this one's.
package feedback

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/adl-lang/adl-go/adl/gojson"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
)

// Format is the one format this package reads and writes. A reader
// that meets a later format says so and reads nothing, prd section 5.
const Format = 1

// SlugMax is the number of characters a slug keeps. A directory name
// carries a title, and a title is a sentence, prd section 7.1.
const SlugMax = 40

// SlugNone is the slug of a title that has no [a-z0-9-] in it. A
// recording with a title of emoji still gets a directory.
const SlugNone = "feedback"

// stampLayout is the first part of a directory's name: the minute the
// report was written, prd section 7.1.
const stampLayout = "20060102-1504"

// Decode reads one Feedback from the ADL JSON of the module. It
// refuses a format it does not know, and the error names the format
// it found: a reader of format 1 that meets a 2 must say which value
// it could not read, prd section 8.3.
func Decode(data []byte) (adlfb.Feedback, error) {
	var (
		out adlfb.Feedback
		err error
	)
	if err = gojson.Unmarshal(data, &out, adlfb.Decode_Feedback); err != nil {
		return out, err
	}
	if out.Format != Format {
		return out, fmt.Errorf("the format is %d, and this reads format %d", out.Format, Format)
	}
	return out, nil
}

// Encode writes one Feedback as the ADL JSON of the module, indented,
// and ends it with a newline. The encoder writes one line, and a
// person reads a report by hand, so the bytes are laid out after the
// encoder wrote them. The value is the same either way.
func Encode(w io.Writer, v adlfb.Feedback) error {
	var (
		data []byte
		out  bytes.Buffer
		err  error
	)
	if data, err = gojson.Marshal(&v, adlfb.Encode_Feedback); err != nil {
		return err
	}
	if err = json.Indent(&out, data, "", "  "); err != nil {
		return err
	}
	out.WriteByte('\n')
	if _, err = w.Write(out.Bytes()); err != nil {
		return err
	}
	return nil
}

// Slug is the part of a directory's name that comes from the title.
// It keeps [a-z0-9-] and cuts at SlugMax, so nothing a client sends
// is a path, prd section 7.1 and section 11.
//
// Every other character becomes a hyphen, a run of hyphens becomes
// one, and a leading or trailing hyphen is dropped. A title with no
// such character at all becomes SlugNone.
func Slug(title string) string {
	var (
		b   strings.Builder
		out string
	)
	for _, r := range strings.ToLower(title) {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			b.WriteRune(r)
		default:
			b.WriteByte('-')
		}
	}
	out = b.String()
	for strings.Contains(out, "--") {
		out = strings.ReplaceAll(out, "--", "-")
	}
	out = strings.Trim(out, "-")
	if len(out) > SlugMax {
		out = strings.TrimRight(out[:SlugMax], "-")
	}
	if out == "" {
		return SlugNone
	}
	return out
}

// DirName is the name of a report's directory: the minute, two
// underscores and the slug, as "20261127-0931__a-key-is-unbound". A
// name that is taken gets "-2", then "-3", so two reports in one
// minute with one title are two directories, prd section 7.1.
//
// The caller says which names are taken, through exists. The server
// passes a stat of the parent directory; a test passes a set. The
// name is a name, not a path: nothing here joins a directory.
func DirName(title string, now time.Time, exists func(string) bool) string {
	var (
		base = now.Format(stampLayout) + "__" + Slug(title)
		name = base
	)
	if exists == nil {
		return name
	}
	for n := 2; exists(name); n++ {
		name = fmt.Sprintf("%s-%d", base, n)
	}
	return name
}

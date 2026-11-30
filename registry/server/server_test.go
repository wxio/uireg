package server

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sort"
	"strings"
	"testing"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry"
	"github.com/wxio/uireg/registry/store"
)

// theType is the type every case in this file draws, prd section 12.1.
var theType = uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc")

// theAdl is one .adl member: bytes to the registry, prd section 3.4.
const theAdl = "module ui_cust_comp { struct Geoloc { Double lat; Double long; }; };"

// newServer opens a store on a temporary root and serves the routes
// over it. It answers the handler, the store and the root.
func newServer(t *testing.T, cfg Config) (http.Handler, *store.Store, string) {
	t.Helper()
	var (
		root = t.TempDir()
		st   *store.Store
		err  error
	)
	if st, err = store.Open(root); err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	cfg.Store = st
	cfg.Writer = st
	return New(cfg), st, root
}

// bindingsOf reads the table and fails the test on an error, which
// the disk store never answers.
func bindingsOf(t *testing.T, st *store.Store) []uireg.Binding {
	t.Helper()
	var (
		bs  []uireg.Binding
		err error
	)
	if bs, err = st.Bindings(); err != nil {
		t.Fatalf("Bindings: %v", err)
	}
	return bs
}

// indexOf reads the index and fails the test on an error, which the
// disk store never answers.
func indexOf(t *testing.T, st *store.Store) []registry.Component {
	t.Helper()
	var (
		comps []registry.Component
		err   error
	)
	if comps, err = st.Index(); err != nil {
		t.Fatalf("Index: %v", err)
	}
	return comps
}

// hashOf is the hex SHA-256 of some bytes, as a manifest writes it.
func hashOf(data []byte) string {
	var sum = sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// manifestOf builds the manifest of one version: one ES module and one
// .adl, no styles.
func manifestOf(name, version, js string) uireg.Manifest {
	return uireg.MakeAll_Manifest(
		name,
		version,
		"a component, for a test",
		"1",
		[]uireg.TypeName{theType},
		[]string{"mapWidget"},
		[]string{"solid-js"},
		uireg.MakeAll_FileRef("component.js", hashOf([]byte(js)), uint64(len(js))),
		types.Make_Maybe_nothing[uireg.FileRef](),
		[]uireg.FileRef{
			uireg.MakeAll_FileRef("ui_cust_comp.adl", hashOf([]byte(theAdl)), uint64(len(theAdl))),
		},
	)
}

// tarball writes one gzipped tar of the members given, in the order of
// their sorted names, so a case reads the same way twice.
func tarball(t *testing.T, members map[string][]byte) []byte {
	t.Helper()
	var (
		buf   bytes.Buffer
		gz    = gzip.NewWriter(&buf)
		tw    = tar.NewWriter(gz)
		names = make([]string, 0, len(members))
		err   error
	)
	for name := range members {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		if err = tw.WriteHeader(&tar.Header{
			Name:     name,
			Mode:     0o644,
			Size:     int64(len(members[name])),
			Typeflag: tar.TypeReg,
		}); err != nil {
			t.Fatalf("tar header %q: %v", name, err)
		}
		if _, err = tw.Write(members[name]); err != nil {
			t.Fatalf("tar body %q: %v", name, err)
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

// packageOf is one publishable package: the manifest, the module and
// the .adl.
func packageOf(t *testing.T, name, version, js string) []byte {
	t.Helper()
	var (
		m    = manifestOf(name, version, js)
		data []byte
		err  error
	)
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		t.Fatalf("Marshal the manifest: %v", err)
	}
	return tarball(t, map[string][]byte{
		"manifest.json":    data,
		"component.js":     []byte(js),
		"ui_cust_comp.adl": []byte(theAdl),
	})
}

// do plays one request and answers the recorder.
func do(h http.Handler, r *http.Request) *httptest.ResponseRecorder {
	var w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

// publish posts one package and fails the test unless the status is the
// one wanted.
func publish(t *testing.T, h http.Handler, body []byte, want int) *httptest.ResponseRecorder {
	t.Helper()
	var (
		r = httptest.NewRequest(http.MethodPost, "/v1/publish", bytes.NewReader(body))
		w = do(h, r)
	)
	if w.Code != want {
		t.Fatalf("POST /v1/publish answered %d, want %d: %s", w.Code, want, w.Body.String())
	}
	return w
}

// bind puts one binding and fails the test unless it is taken.
func bind(t *testing.T, h http.Handler, k keys.Key, component, versionRange string) {
	t.Helper()
	var (
		b    = registry.BindingOf(k, component, versionRange)
		data []byte
		w    *httptest.ResponseRecorder
		err  error
	)
	if data, err = gojson.Marshal(&b, uireg.Encode_Binding); err != nil {
		t.Fatalf("Marshal the binding: %v", err)
	}
	w = do(h, httptest.NewRequest(http.MethodPut, "/v1/bind", bytes.NewReader(data)))
	if w.Code != http.StatusNoContent {
		t.Fatalf("PUT /v1/bind %s answered %d, want 204: %s", k, w.Code, w.Body.String())
	}
}

// resolve posts one Ask and reads the Answer back.
func resolve(t *testing.T, h http.Handler, ask uireg.Ask) (uireg.Answer, *httptest.ResponseRecorder) {
	t.Helper()
	var (
		out  uireg.Answer
		data []byte
		w    *httptest.ResponseRecorder
		err  error
	)
	if data, err = gojson.Marshal(&ask, uireg.Encode_Ask); err != nil {
		t.Fatalf("Marshal the ask: %v", err)
	}
	w = do(h, httptest.NewRequest(http.MethodPost, "/v1/resolve", bytes.NewReader(data)))
	if w.Code != http.StatusOK {
		t.Fatalf("POST /v1/resolve answered %d, want 200: %s", w.Code, w.Body.String())
	}
	if err = gojson.Unmarshal(w.Body.Bytes(), &out, uireg.Decode_Answer); err != nil {
		t.Fatalf("the answer is not an Answer: %v: %s", err, w.Body.String())
	}
	return out, w
}

// askOf is one Ask for theType, with the selectors given.
func askOf(user string, roles, flags []string) uireg.Ask {
	var maybe = types.Make_Maybe_nothing[string]()
	if user != "" {
		maybe = types.Make_Maybe_just(user)
	}
	return uireg.MakeAll_Ask(
		[]uireg.TypeName{theType},
		maybe,
		roles,
		flags,
	)
}

// TestIndexIsEmptyOnAFreshRoot is the phase's Done when: a fresh root
// is a legal empty registry, and the route says so.
func TestIndexIsEmptyOnAFreshRoot(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		body    indexBody
		w       = do(h, httptest.NewRequest(http.MethodGet, "/v1/index.json", nil))
		err     error
	)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /v1/index.json answered %d, want 200", w.Code)
	}
	if err = json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("the answer is not an index: %v: %s", err, w.Body.String())
	}
	if len(body.Components) != 0 {
		t.Errorf("a fresh root holds %d components, want none", len(body.Components))
	}
	if got := strings.TrimSpace(w.Body.String()); got != `{"components":[]}` {
		t.Errorf("the empty index reads %s", got)
	}
}

// TestPublishThenResolveEachClass publishes two components, binds one
// key of each class, and checks that each class answers its own
// component and reports the key that matched, prd section 4.
func TestPublishThenResolveEachClass(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		answer  uireg.Answer
		body    indexBody
		w       *httptest.ResponseRecorder
		err     error
	)
	publish(t, h, packageOf(t, "ui_cust_comp.geoloc", "1.0.0", "export default {api:'1'}"), http.StatusCreated)
	publish(t, h, packageOf(t, "ui_cust_comp.geoloc.leaflet", "2.0.0", "export default {api:'1',leaflet:1}"), http.StatusCreated)

	w = do(h, httptest.NewRequest(http.MethodGet, "/v1/index.json", nil))
	if err = json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("the index is not an index: %v", err)
	}
	if len(body.Components) != 2 {
		t.Fatalf("the index holds %d components, want 2: %s", len(body.Components), w.Body.String())
	}

	// The bare key first: every other class falls to it.
	bind(t, h, keys.Bare(theType), "ui_cust_comp.geoloc", "^1.0.0")
	answer, w = resolve(t, h, askOf("", nil, nil))
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("POST /v1/resolve answers Cache-Control %q, want no-store", w.Header().Get("Cache-Control"))
	}
	if answer.Base != "http://example.com/v1/c/" {
		t.Errorf("the answer's base is %q", answer.Base)
	}
	if len(answer.Hits) != 1 {
		t.Fatalf("the bare ask has %d hits, want 1", len(answer.Hits))
	}
	if answer.Hits[0].Key != "ui_cust_comp.Geoloc" {
		t.Errorf("the bare ask matched the key %q", answer.Hits[0].Key)
	}
	if answer.Hits[0].Version != "1.0.0" {
		t.Errorf("the bare ask answered version %q", answer.Hits[0].Version)
	}

	// One key per class, each pointing at the second component, and
	// each more specific than the bare key.
	for _, c := range []struct {
		name string
		key  keys.Key
		ask  uireg.Ask
	}{
		{
			name: "flag",
			key: keys.Key{
				Class: keys.ClassFlag,
				Value: "beta-map",
				Type:  theType,
			},
			ask: askOf("", nil, []string{"beta-map"}),
		},
		{
			name: "role",
			key: keys.Key{
				Class: keys.ClassRole,
				Value: "analyst",
				Type:  theType,
			},
			ask: askOf("", []string{"analyst"}, []string{"beta-map"}),
		},
		{
			name: "user",
			key: keys.Key{
				Class: keys.ClassUser,
				Value: "dj@wx.io",
				Type:  theType,
			},
			ask: askOf("dj@wx.io", []string{"analyst"}, []string{"beta-map"}),
		},
	} {
		t.Run(c.name, func(t *testing.T) {
			var (
				got uireg.Answer
			)
			bind(t, h, c.key, "ui_cust_comp.geoloc.leaflet", "^2.0.0")
			got, _ = resolve(t, h, c.ask)
			if len(got.Hits) != 1 {
				t.Fatalf("the %s ask has %d hits, want 1", c.name, len(got.Hits))
			}
			if got.Hits[0].Key != c.key.String() {
				t.Errorf("the %s ask matched %q, want %q", c.name, got.Hits[0].Key, c.key.String())
			}
			if got.Hits[0].Component != "ui_cust_comp.geoloc.leaflet" {
				t.Errorf("the %s ask answered %q", c.name, got.Hits[0].Component)
			}
			if got.Hits[0].Version != "2.0.0" {
				t.Errorf("the %s ask answered version %q", c.name, got.Hits[0].Version)
			}
		})
	}
}

// TestResolveGetIsTheSameAnswer is the browser's form of the route: the
// selectors come from the query string.
func TestResolveGetIsTheSameAnswer(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		answer  uireg.Answer
		w       *httptest.ResponseRecorder
		err     error
	)
	publish(t, h, packageOf(t, "ui_cust_comp.geoloc", "1.0.0", "export default {api:'1'}"), http.StatusCreated)
	bind(t, h, keys.Key{
		Class: keys.ClassFlag,
		Value: "beta-map",
		Type:  theType,
	}, "ui_cust_comp.geoloc", "*")
	w = do(h, httptest.NewRequest(http.MethodGet,
		"/v1/resolve?type=ui_cust_comp.Geoloc&flag=beta-map", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("GET /v1/resolve answered %d: %s", w.Code, w.Body.String())
	}
	if err = gojson.Unmarshal(w.Body.Bytes(), &answer, uireg.Decode_Answer); err != nil {
		t.Fatalf("the answer is not an Answer: %v", err)
	}
	if len(answer.Hits) != 1 || answer.Hits[0].Key != "flag:beta-map/ui_cust_comp.Geoloc" {
		t.Fatalf("GET /v1/resolve answered %s", w.Body.String())
	}
	// A query that names no type is a refusal, not an empty answer: the
	// caller wrote the request wrong.
	if w = do(h, httptest.NewRequest(http.MethodGet, "/v1/resolve?flag=beta-map", nil)); w.Code != http.StatusBadRequest {
		t.Errorf("GET /v1/resolve with no type answered %d, want 400", w.Code)
	}
	if w = do(h, httptest.NewRequest(http.MethodGet, "/v1/resolve?type=Geoloc", nil)); w.Code != http.StatusBadRequest {
		t.Errorf("GET /v1/resolve with an unscoped type answered %d, want 400", w.Code)
	}
}

// TestPublishTwiceIs409 is prd section 3.2: a version is published
// once, and the refusal names the hash the registry holds.
func TestPublishTwiceIs409(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		js      = "export default {api:'1'}"
		w       *httptest.ResponseRecorder
	)
	publish(t, h, packageOf(t, "ui_cust_comp.geoloc", "1.0.0", js), http.StatusCreated)
	w = publish(t, h, packageOf(t, "ui_cust_comp.geoloc", "1.0.0", js), http.StatusConflict)
	if !strings.Contains(w.Body.String(), hashOf([]byte(js))) {
		t.Errorf("the 409 does not name the stored hash: %s", w.Body.String())
	}
	// A second version of the same component is not a duplicate.
	publish(t, h, packageOf(t, "ui_cust_comp.geoloc", "1.1.0", js+"\n"), http.StatusCreated)
}

// TestFileRouteHeaders is prd section 5.2: a member is served with its
// hash as the ETag and a long Cache-Control, because a version never
// changes.
func TestFileRouteHeaders(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		js      = "export default {api:'1'}"
		etag    = `"` + hashOf([]byte(js)) + `"`
		r       *http.Request
		w       *httptest.ResponseRecorder
	)
	publish(t, h, packageOf(t, "ui_cust_comp.geoloc", "1.0.0", js), http.StatusCreated)
	w = do(h, httptest.NewRequest(http.MethodGet, "/v1/c/ui_cust_comp.geoloc/1.0.0/component.js", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("the file route answered %d: %s", w.Code, w.Body.String())
	}
	if w.Body.String() != js {
		t.Errorf("the file route answered %q", w.Body.String())
	}
	if w.Header().Get("ETag") != etag {
		t.Errorf("the ETag is %q, want %q", w.Header().Get("ETag"), etag)
	}
	if w.Header().Get("Cache-Control") != fileCacheControl {
		t.Errorf("the Cache-Control is %q, want %q", w.Header().Get("Cache-Control"), fileCacheControl)
	}
	if w.Header().Get("Content-Type") != "text/javascript; charset=utf-8" {
		t.Errorf("the Content-Type is %q", w.Header().Get("Content-Type"))
	}
	// The ETag the answer gave is the one a browser sends back.
	r = httptest.NewRequest(http.MethodGet, "/v1/c/ui_cust_comp.geoloc/1.0.0/component.js", nil)
	r.Header.Set("If-None-Match", etag)
	if w = do(h, r); w.Code != http.StatusNotModified {
		t.Errorf("a request with the ETag answered %d, want 304", w.Code)
	}
}

// TestFileRouteRefusesWhatFilesJSONDoesNotName is prd section 13.7: the
// member is looked up in files.json, and a path that is not a line of
// it is a 404 and not a read.
func TestFileRouteRefusesWhatFilesJSONDoesNotName(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		w       *httptest.ResponseRecorder
	)
	publish(t, h, packageOf(t, "ui_cust_comp.geoloc", "1.0.0", "export default {api:'1'}"), http.StatusCreated)
	for _, c := range []struct {
		name string
		path string
		want int
	}{
		{
			name: "a member the version does not hold",
			path: "/v1/c/ui_cust_comp.geoloc/1.0.0/component.css",
			want: http.StatusNotFound,
		},
		{
			// manifest.json is the one member the store does not hold as
			// bytes: it is served from the value the publish gave, which
			// TestManifestMember below checks.
			name: "the manifest, which is served from the value",
			path: "/v1/c/ui_cust_comp.geoloc/1.0.0/manifest.json",
			want: http.StatusOK,
		},
		{
			name: "a file of the store's own tree",
			path: "/v1/c/ui_cust_comp.geoloc/1.0.0/files.json",
			want: http.StatusNotFound,
		},
		{
			name: "a name that is not the store's pattern",
			path: "/v1/c/UI_CUST_COMP/1.0.0/component.js",
			want: http.StatusBadRequest,
		},
		{
			name: "a version that is not three numbers",
			path: "/v1/c/ui_cust_comp.geoloc/latest/component.js",
			want: http.StatusBadRequest,
		},
		{
			name: "a version the store does not hold",
			path: "/v1/c/ui_cust_comp.geoloc/9.0.0/component.js",
			want: http.StatusNotFound,
		},
	} {
		t.Run(c.name, func(t *testing.T) {
			if w = do(h, httptest.NewRequest(http.MethodGet, c.path, nil)); w.Code != c.want {
				t.Errorf("GET %s answered %d, want %d: %s", c.path, w.Code, c.want, w.Body.String())
			}
		})
	}
}

// TestManifestMember is the member route over manifest.json, which
// `uireg show` and `uireg fetch` read.
//
// The store holds no such member — a manifest cannot name its own hash,
// so the publish takes it as a value — and the route answers it from
// that value. The bytes are the ADL JSON of prd section 5.1, so they
// decode as the Manifest that was published, and the answer is
// immutable like every other member of a version.
func TestManifestMember(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		path    = "/v1/c/ui_cust_comp.geoloc/1.0.0/manifest.json"
		want    = manifestOf("ui_cust_comp.geoloc", "1.0.0", "export default {api:'1'}")
		got     uireg.Manifest
		w       *httptest.ResponseRecorder
		err     error
	)
	publish(t, h, packageOf(t, "ui_cust_comp.geoloc", "1.0.0", "export default {api:'1'}"), http.StatusCreated)
	if w = do(h, httptest.NewRequest(http.MethodGet, path, nil)); w.Code != http.StatusOK {
		t.Fatalf("GET %s answered %d: %s", path, w.Code, w.Body.String())
	}
	if err = gojson.Unmarshal(w.Body.Bytes(), &got, uireg.Decode_Manifest); err != nil {
		t.Fatalf("the manifest does not decode: %v", err)
	}
	if got.Name != want.Name || got.Version != want.Version {
		t.Errorf("the route answered %s %s, want %s %s",
			got.Name, got.Version, want.Name, want.Version)
	}
	if got.JsModule.Sha256 != want.JsModule.Sha256 {
		t.Errorf("the route answered jsModule %s, want %s",
			got.JsModule.Sha256, want.JsModule.Sha256)
	}
	if w.Header().Get("Cache-Control") != fileCacheControl {
		t.Errorf("the manifest is served with Cache-Control %q, want %q",
			w.Header().Get("Cache-Control"), fileCacheControl)
	}
	// The ETag closes the second read, as it does for every other member.
	var etag = w.Header().Get("ETag")
	if etag == "" {
		t.Fatalf("the manifest is served with no ETag")
	}
	var r = httptest.NewRequest(http.MethodGet, path, nil)
	r.Header.Set("If-None-Match", etag)
	if w = do(h, r); w.Code != http.StatusNotModified {
		t.Errorf("GET %s with the ETag answered %d, want 304", path, w.Code)
	}
}

// TestCORSSplit is prd sections 5.2 and 13.4: every GET and POST
// /v1/resolve answer the header, and publish and bind answer none at
// all, so a hostile page in another tab cannot make the browser publish
// for it.
func TestCORSSplit(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		w       *httptest.ResponseRecorder
	)
	publish(t, h, packageOf(t, "ui_cust_comp.geoloc", "1.0.0", "export default {api:'1'}"), http.StatusCreated)
	for _, c := range []struct {
		name   string
		method string
		path   string
		body   string
		want   string
	}{
		{
			name:   "the index",
			method: http.MethodGet,
			path:   "/v1/index.json",
			want:   "*",
		},
		{
			name:   "the bindings",
			method: http.MethodGet,
			path:   "/v1/bindings.json",
			want:   "*",
		},
		{
			name:   "a file",
			method: http.MethodGet,
			path:   "/v1/c/ui_cust_comp.geoloc/1.0.0/component.js",
			want:   "*",
		},
		{
			name:   "the resolve, by GET",
			method: http.MethodGet,
			path:   "/v1/resolve?type=ui_cust_comp.Geoloc",
			want:   "*",
		},
		{
			name:   "the resolve, by POST",
			method: http.MethodPost,
			path:   "/v1/resolve",
			body:   `{"types":[{"moduleName":"ui_cust_comp","name":"Geoloc"}]}`,
			want:   "*",
		},
		{
			name:   "the resolve's preflight",
			method: http.MethodOptions,
			path:   "/v1/resolve",
			want:   "*",
		},
		{
			name:   "the publish",
			method: http.MethodPost,
			path:   "/v1/publish",
			body:   "not a package",
			want:   "",
		},
		{
			name:   "the bind",
			method: http.MethodPut,
			path:   "/v1/bind",
			body:   "not a binding",
			want:   "",
		},
		{
			name:   "the unbind",
			method: http.MethodDelete,
			path:   "/v1/bind?key=ui_cust_comp.Geoloc",
			want:   "",
		},
		{
			name:   "the publish's preflight, which there is none of",
			method: http.MethodOptions,
			path:   "/v1/publish",
			want:   "",
		},
	} {
		t.Run(c.name, func(t *testing.T) {
			w = do(h, httptest.NewRequest(c.method, c.path, strings.NewReader(c.body)))
			if got := w.Header().Get(allowOrigin); got != c.want {
				t.Errorf("%s %s answers %s %q, want %q", c.method, c.path, allowOrigin, got, c.want)
			}
		})
	}
}

// TestBindingsRoute is the table as bindings.json holds it: the ADL
// JSON of a vector of Binding, and no second encoding.
func TestBindingsRoute(t *testing.T) {
	var (
		h, st, _ = newServer(t, Config{})
		bs       = []uireg.Binding{}
		w        *httptest.ResponseRecorder
		err      error
	)
	w = do(h, httptest.NewRequest(http.MethodGet, "/v1/bindings.json", nil))
	if w.Code != http.StatusOK || strings.TrimSpace(w.Body.String()) != "[]" {
		t.Fatalf("a fresh root's bindings read %d %s", w.Code, w.Body.String())
	}
	bind(t, h, keys.Bare(theType), "ui_cust_comp.geoloc", "^1.0.0")
	w = do(h, httptest.NewRequest(http.MethodGet, "/v1/bindings.json", nil))
	if err = gojson.Unmarshal(w.Body.Bytes(), &bs, func(r *gojson.Reader, v *[]uireg.Binding) error {
		return gojson.DecodeVector(r, v, uireg.Decode_Binding)
	}); err != nil {
		t.Fatalf("the answer is not a vector of Binding: %v: %s", err, w.Body.String())
	}
	if len(bs) != 1 || bs[0].Component != "ui_cust_comp.geoloc" {
		t.Fatalf("the bindings read %s", w.Body.String())
	}
	// The route and the store agree, because the route asks the store.
	if len(bindingsOf(t, st)) != 1 {
		t.Errorf("the store holds %d bindings", len(bindingsOf(t, st)))
	}
	// A bind the store refuses is a 400 and not a written table.
	w = do(h, httptest.NewRequest(http.MethodPut, "/v1/bind", strings.NewReader(
		`{"selector":{"flag":"beta"},"typeName":{"moduleName":"ui_cust_comp","name":"Geoloc"},"component":"ui_cust_comp.geoloc","versionRange":"not a range"}`)))
	if w.Code != http.StatusBadRequest {
		t.Errorf("a bind with a bad range answered %d, want 400: %s", w.Code, w.Body.String())
	}
}

// TestUnbind removes one key, and is idempotent: prd section 5.2 gives
// the route one status, so a key that was never bound answers it too.
func TestUnbind(t *testing.T) {
	var (
		h, st, _ = newServer(t, Config{})
		w        *httptest.ResponseRecorder
	)
	bind(t, h, keys.Bare(theType), "ui_cust_comp.geoloc", "^1.0.0")
	w = do(h, httptest.NewRequest(http.MethodDelete, "/v1/bind?key=ui_cust_comp.Geoloc", nil))
	if w.Code != http.StatusNoContent {
		t.Fatalf("DELETE /v1/bind answered %d: %s", w.Code, w.Body.String())
	}
	if len(bindingsOf(t, st)) != 0 {
		t.Errorf("the store holds %d bindings after the unbind", len(bindingsOf(t, st)))
	}
	if w = do(h, httptest.NewRequest(http.MethodDelete, "/v1/bind?key=ui_cust_comp.Geoloc", nil)); w.Code != http.StatusNoContent {
		t.Errorf("a second DELETE answered %d, want 204", w.Code)
	}
	if w = do(h, httptest.NewRequest(http.MethodDelete, "/v1/bind", nil)); w.Code != http.StatusBadRequest {
		t.Errorf("DELETE with no key answered %d, want 400", w.Code)
	}
	if w = do(h, httptest.NewRequest(http.MethodDelete, "/v1/bind?key=flag:/x.Y", nil)); w.Code != http.StatusBadRequest {
		t.Errorf("DELETE with a bad key answered %d, want 400", w.Code)
	}
}

// TestMethodsAreTheRoutes checks that a method the table does not give
// a route is refused by the mux, and no handler reads it.
func TestMethodsAreTheRoutes(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		w       *httptest.ResponseRecorder
	)
	for _, c := range []struct {
		method string
		path   string
	}{
		{method: http.MethodGet, path: "/v1/publish"},
		{method: http.MethodGet, path: "/v1/bind"},
		{method: http.MethodPost, path: "/v1/index.json"},
		{method: http.MethodDelete, path: "/v1/c/ui_cust_comp.geoloc/1.0.0/component.js"},
	} {
		t.Run(c.method+" "+c.path, func(t *testing.T) {
			if w = do(h, httptest.NewRequest(c.method, c.path, nil)); w.Code != http.StatusMethodNotAllowed {
				t.Errorf("%s %s answered %d, want 405", c.method, c.path, w.Code)
			}
		})
	}
}

// TestPublishRefusesAManifestThatDoesNotMatch is the store's check,
// through the route: a member the manifest does not name, and a member
// whose bytes are not the hash it gave.
func TestPublishRefusesAManifestThatDoesNotMatch(t *testing.T) {
	var (
		h, st, root = newServer(t, Config{})
		m           = manifestOf("ui_cust_comp.geoloc", "1.0.0", "export default {api:'1'}")
		data        []byte
		err         error
	)
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		t.Fatalf("Marshal: %v", err)
	}
	// The module's bytes are not the ones the manifest hashed.
	publish(t, h, tarball(t, map[string][]byte{
		"manifest.json":    data,
		"component.js":     []byte("export default {api:'2'}"),
		"ui_cust_comp.adl": []byte(theAdl),
	}), http.StatusBadRequest)
	// A member the manifest does not name.
	publish(t, h, tarball(t, map[string][]byte{
		"manifest.json":    data,
		"component.js":     []byte("export default {api:'1'}"),
		"ui_cust_comp.adl": []byte(theAdl),
		"README.md":        []byte("hello"),
	}), http.StatusBadRequest)
	// A package with no manifest at all.
	publish(t, h, tarball(t, map[string][]byte{
		"component.js": []byte("export default {api:'1'}"),
	}), http.StatusBadRequest)
	assertNothingWritten(t, st, root)
}

// TestAnswerBaseBehindAProxy: the base of an answer carries the scheme
// the **client** used, not the one the request arrived on.
//
// A proxy that ends the TLS forwards plain HTTP, so a registry behind
// Tailscale Serve sees no TLS on a request the page made over HTTPS. A
// base of `http://` is then a URL the page cannot fetch: the browser
// refuses it as mixed content, and nothing answers on that port. The
// stack of prd section 18 drew no component for that reason, and prd
// section 18.4 is the case.
func TestAnswerBaseBehindAProxy(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{})
		cases   = []struct {
			name   string
			header string
			want   string
		}{
			{"no header, as on loopback", "", "http://example.com/v1/c/"},
			{"a proxy that ended the TLS", "https", "https://example.com/v1/c/"},
			{"a proxy that did not", "http", "http://example.com/v1/c/"},
			{"a chain of proxies, the client first", "https, http", "https://example.com/v1/c/"},
			{"spaces and capitals", " HTTPS ", "https://example.com/v1/c/"},
			{"a value that is neither", "gopher", "http://example.com/v1/c/"},
		}
	)
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var (
				r      = httptest.NewRequest(http.MethodGet, "/v1/resolve?type=ui_cust_comp.Geoloc", nil)
				w      *httptest.ResponseRecorder
				answer uireg.Answer
				err    error
			)
			if c.header != "" {
				r.Header.Set("X-Forwarded-Proto", c.header)
			}
			w = do(h, r)
			if w.Code != http.StatusOK {
				t.Fatalf("GET /v1/resolve: %d: %s", w.Code, w.Body.String())
			}
			if err = gojson.Unmarshal(w.Body.Bytes(), &answer, uireg.Decode_Answer); err != nil {
				t.Fatalf("the answer: %v", err)
			}
			if answer.Base != c.want {
				t.Errorf("the base is %q, want %q", answer.Base, c.want)
			}
		})
	}
}

// TestAnswerBasePublicURL: --public-url wins over the request and over
// the header, for a deploy whose proxy says nothing. A trailing slash
// on the flag is the same URL as none.
func TestAnswerBasePublicURL(t *testing.T) {
	var cases = []struct {
		given string
		want  string
	}{
		{"https://node.tail1234.ts.net:8448", "https://node.tail1234.ts.net:8448/v1/c/"},
		{"https://node.tail1234.ts.net:8448/", "https://node.tail1234.ts.net:8448/v1/c/"},
	}
	for _, c := range cases {
		t.Run(c.given, func(t *testing.T) {
			var (
				h, _, _ = newServer(t, Config{
					PublicURL: c.given,
				})
				r      = httptest.NewRequest(http.MethodGet, "/v1/resolve?type=ui_cust_comp.Geoloc", nil)
				w      *httptest.ResponseRecorder
				answer uireg.Answer
				err    error
			)
			// The header says the other thing, and the flag still wins.
			r.Header.Set("X-Forwarded-Proto", "http")
			w = do(h, r)
			if err = gojson.Unmarshal(w.Body.Bytes(), &answer, uireg.Decode_Answer); err != nil {
				t.Fatalf("the answer: %v", err)
			}
			if answer.Base != c.want {
				t.Errorf("the base is %q, want %q", answer.Base, c.want)
			}
		})
	}
}

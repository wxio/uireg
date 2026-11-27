package server

import "net/http"

// The CORS split of prd section 5.2 and 13.4.
//
// **Every GET, and POST /v1/resolve, answer
// `Access-Control-Allow-Origin: *`.** The page is on another origin —
// the explorer's, or the dev server's — and it reads the index, the
// bindings, a resolve and a component's bytes.
//
// **POST /v1/publish, PUT /v1/bind and DELETE /v1/bind answer no CORS
// header at all**, and no preflight either. So a hostile page in
// another tab cannot make the browser publish a component or move a
// binding: the browser refuses to show it the answer, and refuses the
// preflight before that. It does not stop a program, which is prd
// section 13.1, and the CORS split is a partial measure beside it.
const (
	// allowOrigin is the header a page needs to read an answer.
	allowOrigin = "Access-Control-Allow-Origin"
	// allowMethods and allowHeaders answer the preflight of POST
	// /v1/resolve, which carries a Content-Type and is not a simple
	// request.
	allowMethods = "Access-Control-Allow-Methods"
	allowHeaders = "Access-Control-Allow-Headers"
	// maxAge is how long a browser may hold the preflight's answer.
	maxAge = "Access-Control-Max-Age"
)

// cors is the wrapper of a route a page may call. It sets the header
// before the handler runs, so a refusal carries it too and the page
// reads the status and the reason.
func cors(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set(allowOrigin, "*")
		h(w, r)
	}
}

// preflight answers OPTIONS /v1/resolve. It is the one preflight the
// service answers: a GET of the index, the bindings or a file is a
// simple request and needs none, and publish and bind answer none on
// purpose.
func preflight(w http.ResponseWriter, r *http.Request) {
	w.Header().Set(allowOrigin, "*")
	w.Header().Set(allowMethods, "GET, POST")
	w.Header().Set(allowHeaders, "content-type")
	w.Header().Set(maxAge, "600")
	w.WriteHeader(http.StatusNoContent)
}

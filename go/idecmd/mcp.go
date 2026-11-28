// The MCP endpoint of 010 prd section 3: /mcp on the service's port,
// speaking the streamable HTTP transport through the official Go SDK
// (github.com/modelcontextprotocol/go-sdk).
//
// **The MCP layer holds no logic.** Each tool is one route's handler,
// called in-process through a small recorder: the tool builds the
// route's request, runs the handler, and answers the route's body. So
// the routes and the tools cannot drift, and every refusal an agent
// reads — the counter rule, the 404's sentence, the release denial —
// is the route's own.
//
// The tool set mirrors the agent surface of 003 section 2: the draft
// CRUD, the build, the errors, the checks, the render, the context,
// the rules — and the release door, which stays behind
// `--allow-release` exactly as the route does, because it is the
// route. 003's question 3 — what this transport costs in bytes and in
// dependencies — is recorded in 003's PRD.
package idecmd

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// mcpPath is the MCP endpoint, prd section 3.
const mcpPath = "/mcp"

// mcpHandler serves /mcp: the SDK's streamable HTTP handler, over one
// server. Every session gets the same server, because the tools hold
// no session state — the draft store is the state.
func (s *site) mcpHandler() http.Handler {
	var srv = s.mcpServer()
	return mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server {
		return srv
	}, nil)
}

// routeRecorder captures one in-process route call: the status and
// the body, and nothing else — the tools read no header.
type routeRecorder struct {
	status int
	header http.Header
	body   bytes.Buffer
}

func (rr *routeRecorder) Header() http.Header {
	return rr.header
}

func (rr *routeRecorder) Write(p []byte) (int, error) {
	if rr.status == 0 {
		rr.status = http.StatusOK
	}
	return rr.body.Write(p)
}

func (rr *routeRecorder) WriteHeader(status int) {
	if rr.status == 0 {
		rr.status = status
	}
}

// callRoute runs one route's handler in-process. target is the
// route's path, for the handler's own log line; pathValues carries
// what the mux would have parsed from it. No request leaves the
// process: the tool and the page share the same Go function.
func (s *site) callRoute(h http.HandlerFunc, method, target string, pathValues map[string]string, body []byte) *routeRecorder {
	var (
		rec = &routeRecorder{
			header: http.Header{},
		}
		req *http.Request
		err error
	)
	if req, err = http.NewRequest(method, target, bytes.NewReader(body)); err != nil {
		rec.status = http.StatusInternalServerError
		rec.body.WriteString(err.Error())
		return rec
	}
	for name, value := range pathValues {
		req.SetPathValue(name, value)
	}
	h(rec, req)
	return rec
}

// toolAnswer turns one route's answer into a tool result. A status
// outside 2xx is a tool error that carries the route's own sentence,
// so the agent reads the same refusal a page caller reads.
func toolAnswer(rec *routeRecorder) (*mcp.CallToolResult, any, error) {
	if rec.status < 200 || rec.status > 299 {
		return nil, nil, fmt.Errorf("%d: %s", rec.status, bytes.TrimSpace(rec.body.Bytes()))
	}
	return &mcp.CallToolResult{
		Content: []mcp.Content{
			&mcp.TextContent{
				Text: rec.body.String(),
			},
		},
	}, nil, nil
}

// mcpDraftArgs names one draft.
type mcpDraftArgs struct {
	ID string `json:"id" jsonschema:"the draft's id, a component name like ui_hello.Hello"`
}

// mcpCreateArgs is create_draft's input. Files is optional: an empty
// set asks for the scaffold's blank, rendered for the id.
type mcpCreateArgs struct {
	ID    string            `json:"id" jsonschema:"the draft's id, a component name like ui_hello.Hello"`
	Files map[string]string `json:"files,omitempty" jsonschema:"the first file set, a slash path to its text; omit it to start from the scaffold's blank"`
}

// mcpWriteArgs is write_draft_files' input: the counter rule of prd
// section 2, carried into the tool's schema.
type mcpWriteArgs struct {
	ID      string            `json:"id" jsonschema:"the draft's id"`
	Counter uint64            `json:"counter" jsonschema:"the counter the last read answered; the answer says stale where another write landed in between"`
	Files   map[string]string `json:"files" jsonschema:"the whole file set, a slash path to its text; it replaces the stored set"`
}

// mcpBuildArgs is build_draft's input: the build route's body, with
// the draft's id in front.
type mcpBuildArgs struct {
	ID    string            `json:"id" jsonschema:"the draft's id"`
	Entry string            `json:"entry" jsonschema:"the member the bundle starts at, as src/index.js"`
	Files map[string]string `json:"files" jsonschema:"the transformed set: plain JavaScript, because the Solid transform runs outside this service"`
}

// mcpServer is the tool surface as an MCP server: eleven tools, each
// one route. The names and the sentences stay small, because an agent
// carries every one of them in context.
func (s *site) mcpServer() *mcp.Server {
	var srv = mcp.NewServer(&mcp.Implementation{
		Name:    "uireg-ide",
		Version: "dev",
	}, nil)
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "list_drafts",
		Description: "List every draft: its id, its change counter, and whether it is built.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in struct{}) (*mcp.CallToolResult, any, error) {
		return toolAnswer(s.callRoute(s.withDrafts(s.serveDraftList),
			http.MethodGet, draftsPath, nil, nil))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "create_draft",
		Description: "Create one draft. Omit files to start from the scaffold's blank.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in mcpCreateArgs) (*mcp.CallToolResult, any, error) {
		var (
			files = in.Files
			body  []byte
			err   error
		)
		if len(files) == 0 {
			// The blank door's handler renders the scaffold for the id,
			// so the tool's blank and the page's are one sample.
			var (
				rec = s.callRoute(s.serveScaffold, http.MethodGet,
					scaffoldPath+"?name="+url.QueryEscape(in.ID), nil, nil)
				blank scaffoldResponse
			)
			if rec.status != http.StatusOK {
				return nil, nil, fmt.Errorf("%d: %s", rec.status, bytes.TrimSpace(rec.body.Bytes()))
			}
			if err = json.Unmarshal(rec.body.Bytes(), &blank); err != nil {
				return nil, nil, err
			}
			files = blank.Files
		}
		if body, err = json.Marshal(draftCreateRequest{
			ID:    in.ID,
			Files: files,
		}); err != nil {
			return nil, nil, err
		}
		return toolAnswer(s.callRoute(s.withDrafts(s.serveDraftCreate),
			http.MethodPost, draftsPath, nil, body))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "read_draft_files",
		Description: "Read one draft's file set and its change counter.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in mcpDraftArgs) (*mcp.CallToolResult, any, error) {
		return toolAnswer(s.callRoute(s.withDrafts(s.serveDraftFiles),
			http.MethodGet, "/v1/drafts/"+in.ID+"/files.json", draftValues(in.ID), nil))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "write_draft_files",
		Description: "Replace one draft's file set. Carry the counter you last read; the answer says stale where another write landed.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in mcpWriteArgs) (*mcp.CallToolResult, any, error) {
		var (
			body []byte
			err  error
		)
		if body, err = json.Marshal(draftWriteRequest{
			Counter: &in.Counter,
			Files:   in.Files,
		}); err != nil {
			return nil, nil, err
		}
		return toolAnswer(s.callRoute(s.withDrafts(s.serveDraftWrite),
			http.MethodPut, "/v1/drafts/"+in.ID+"/files", draftValues(in.ID), body))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "build_draft",
		Description: "Build one draft and persist the result. Send the transformed set: plain JavaScript, no .tsx — the Solid transform runs outside this service.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in mcpBuildArgs) (*mcp.CallToolResult, any, error) {
		var (
			body []byte
			err  error
		)
		if body, err = json.Marshal(buildRequest{
			Entry: in.Entry,
			Files: in.Files,
		}); err != nil {
			return nil, nil, err
		}
		return toolAnswer(s.callRoute(s.withDrafts(s.serveDraftBuild),
			http.MethodPost, "/v1/drafts/"+in.ID+"/build", draftValues(in.ID), body))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "read_errors",
		Description: "Read the last build's errors: file, line, column, message, both counts 1-based. A clean build answers an empty list.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in mcpDraftArgs) (*mcp.CallToolResult, any, error) {
		return toolAnswer(s.callRoute(s.withDrafts(s.serveDraftErrors),
			http.MethodGet, "/v1/drafts/"+in.ID+"/errors.json", draftValues(in.ID), nil))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "read_checks",
		Description: "Read the static contract checks over one draft: manifest, api, build, veditor, pack.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in mcpDraftArgs) (*mcp.CallToolResult, any, error) {
		return toolAnswer(s.callRoute(s.withDrafts(s.serveDraftChecks),
			http.MethodGet, "/v1/drafts/"+in.ID+"/checks.json", draftValues(in.ID), nil))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "read_render",
		Description: "Read the render contract: the declared renders and the build's state. There is no DOM; the service runs no JavaScript.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in mcpDraftArgs) (*mcp.CallToolResult, any, error) {
		return toolAnswer(s.callRoute(s.withDrafts(s.serveDraftRender),
			http.MethodGet, "/v1/drafts/"+in.ID+"/render.json", draftValues(in.ID), nil))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "read_context",
		Description: "Read the registry context: the registry, the host package, the api, the Solid range, and the bound type names.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in struct{}) (*mcp.CallToolResult, any, error) {
		return toolAnswer(s.callRoute(s.serveContext,
			http.MethodGet, contextPath, nil, nil))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "read_rules",
		Description: "Read the rules a component must not break, as Markdown.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in struct{}) (*mcp.CallToolResult, any, error) {
		return toolAnswer(s.callRoute(s.serveRules,
			http.MethodGet, rulesPath, nil, nil))
	})
	mcp.AddTool(srv, &mcp.Tool{
		Name:        "release_draft",
		Description: "Publish and bind one draft through the service's client. Denied unless the service runs with --allow-release.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in mcpDraftArgs) (*mcp.CallToolResult, any, error) {
		return toolAnswer(s.callRoute(s.withDrafts(s.serveDraftRelease),
			http.MethodPost, "/v1/drafts/"+in.ID+"/release", draftValues(in.ID), nil))
	})
	return srv
}

// draftValues is the one path value the draft routes read.
func draftValues(id string) map[string]string {
	return map[string]string{
		"id": id,
	}
}

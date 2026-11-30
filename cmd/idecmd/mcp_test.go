package idecmd

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/wxio/uireg/registry/scaffold"
)

// mcpSession connects the SDK's own client to one site, over the
// streamable HTTP transport against httptest — the proof the plan
// asks for: a real MCP client, a real HTTP hop, the service's mux.
func mcpSession(t *testing.T, s *site) *mcp.ClientSession {
	t.Helper()
	var (
		ts = httptest.NewServer(s.mux())
		cl = mcp.NewClient(&mcp.Implementation{
			Name:    "test-harness",
			Version: "v0",
		}, nil)
		ses *mcp.ClientSession
		err error
	)
	t.Cleanup(ts.Close)
	if ses, err = cl.Connect(context.Background(), &mcp.StreamableClientTransport{
		Endpoint: ts.URL + mcpPath,
	}, nil); err != nil {
		t.Fatalf("connecting the MCP client: %v", err)
	}
	t.Cleanup(func() { _ = ses.Close() })
	return ses
}

// callTool calls one tool and fails the test on a protocol error. A
// tool error is the answer, not a failure: the caller reads IsError.
func callTool(t *testing.T, ses *mcp.ClientSession, name string, args map[string]any) *mcp.CallToolResult {
	t.Helper()
	var (
		res *mcp.CallToolResult
		err error
	)
	if res, err = ses.CallTool(context.Background(), &mcp.CallToolParams{
		Name:      name,
		Arguments: args,
	}); err != nil {
		t.Fatalf("calling %s: %v", name, err)
	}
	return res
}

// toolText is one result's first text content.
func toolText(t *testing.T, res *mcp.CallToolResult) string {
	t.Helper()
	var (
		tc *mcp.TextContent
		ok bool
	)
	if len(res.Content) == 0 {
		t.Fatal("the result carries no content")
	}
	if tc, ok = res.Content[0].(*mcp.TextContent); !ok {
		t.Fatalf("the content is not text: %T", res.Content[0])
	}
	return tc.Text
}

// mcpToolNames is the whole tool set, prd section 3: the agent
// surface of 003 section 2, plus the separated release.
var mcpToolNames = []string{
	"build_draft",
	"create_draft",
	"list_drafts",
	"read_checks",
	"read_context",
	"read_draft_files",
	"read_errors",
	"read_render",
	"read_rules",
	"release_draft",
	"write_draft_files",
}

// TestMCPToolSurface is phase 6's done-when: the SDK's client lists
// the tools, creates a draft from the scaffold's blank, writes it,
// builds it, reads the errors — and is refused release, because the
// service runs without --allow-release.
func TestMCPToolSurface(t *testing.T) {
	var (
		s, _  = draftSite(t)
		ses   = mcpSession(t, s)
		tools *mcp.ListToolsResult
		res   *mcp.CallToolResult
		seen  = map[string]bool{}
		err   error
	)
	// 1. The tools list, by name.
	if tools, err = ses.ListTools(context.Background(), nil); err != nil {
		t.Fatalf("listing the tools: %v", err)
	}
	for _, tool := range tools.Tools {
		seen[tool.Name] = true
	}
	if len(tools.Tools) != len(mcpToolNames) {
		t.Errorf("the server lists %d tools, want %d", len(tools.Tools), len(mcpToolNames))
	}
	for _, name := range mcpToolNames {
		if !seen[name] {
			t.Errorf("the server does not list %q", name)
		}
	}
	// 2. Create from the scaffold's blank: no files given.
	res = callTool(t, ses, "create_draft", map[string]any{
		"id": "ui_hello.Hello",
	})
	if res.IsError {
		t.Fatalf("create_draft refused the blank: %s", toolText(t, res))
	}
	// 3. The files read back: the scaffold's editable four.
	res = callTool(t, ses, "read_draft_files", map[string]any{
		"id": "ui_hello.Hello",
	})
	if res.IsError || !strings.Contains(toolText(t, res), "src/index.tsx") {
		t.Fatalf("the blank's files do not hold src/index.tsx: %s", toolText(t, res))
	}
	// 4. An edit: the write carries the counter it read, and wins.
	res = callTool(t, ses, "write_draft_files", map[string]any{
		"id":      "ui_hello.Hello",
		"counter": 1,
		"files":   toAny(draftSet("edited over MCP")),
	})
	if res.IsError {
		t.Fatalf("write_draft_files refused: %s", toolText(t, res))
	}
	// 5. The build, with the transformed set, and a clean errors read.
	res = callTool(t, ses, "build_draft", map[string]any{
		"id":    "ui_hello.Hello",
		"entry": "src/index.js",
		"files": toAny(tinySet),
	})
	if res.IsError {
		t.Fatalf("build_draft refused: %s", toolText(t, res))
	}
	res = callTool(t, ses, "read_errors", map[string]any{
		"id": "ui_hello.Hello",
	})
	if res.IsError || !strings.Contains(toolText(t, res), `"errors":[]`) {
		t.Fatalf("the clean build's errors are not the empty list: %s", toolText(t, res))
	}
	// 6. The release is refused by default, with the route's own
	// sentence — the tool is the route, so the denial is one text.
	res = callTool(t, ses, "release_draft", map[string]any{
		"id": "ui_hello.Hello",
	})
	if !res.IsError {
		t.Fatal("release_draft was not refused without --allow-release")
	}
	if !strings.Contains(toolText(t, res), "release is denied") {
		t.Errorf("the refusal is not the route's sentence: %s", toolText(t, res))
	}
}

// TestMCPReleaseAllowed: with --allow-release, the same tool releases
// a packable draft through the service's client, against a real
// registry over httptest — the flag is the one difference.
func TestMCPReleaseAllowed(t *testing.T) {
	var (
		reg  = testRegistry(t)
		s    = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
		fork = forkExample(t, "geoloc", "ui_cust_comp.Geoloc", "ui_cust_comp.adl")
		ses  *mcp.ClientSession
		res  *mcp.CallToolResult
	)
	s.allowRelease = true
	ses = mcpSession(t, s)
	res = callTool(t, ses, "create_draft", map[string]any{
		"id":    fork.name,
		"files": toAny(fork.files),
	})
	if res.IsError {
		t.Fatalf("create_draft refused the fork: %s", toolText(t, res))
	}
	res = callTool(t, ses, "build_draft", map[string]any{
		"id":    fork.name,
		"entry": "src/index.js",
		"files": toAny(fork.build),
	})
	if res.IsError {
		t.Fatalf("build_draft refused the fork: %s", toolText(t, res))
	}
	res = callTool(t, ses, "release_draft", map[string]any{
		"id": fork.name,
	})
	if res.IsError {
		t.Fatalf("release_draft refused with --allow-release: %s", toolText(t, res))
	}
	if !strings.Contains(toolText(t, res), `"manifest"`) ||
		!strings.Contains(toolText(t, res), `"bindings"`) {
		t.Errorf("the release's answer is not the publish shape: %s", toolText(t, res))
	}
	// The context now names the published types, read over the same
	// session: the release landed in the registry, not in the store.
	res = callTool(t, ses, "read_context", nil)
	if res.IsError || !strings.Contains(toolText(t, res), "ui_cust_comp") {
		t.Errorf("the context does not name the released types: %s", toolText(t, res))
	}
}

// toAny widens a string map for a tool's arguments.
func toAny(files map[string]string) map[string]any {
	var out = map[string]any{}
	for name, text := range files {
		out[name] = text
	}
	return out
}

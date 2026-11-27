module uireg

go 1.27.1

// goadlc is a go tool of this module alone: a tool directive does not
// reach another module, and this project has its own go.work. goadlc
// runs the adlc binary, which the dev shell puts on PATH; the
// Taskfile's generate task steps over itself where adlc is absent.
tool github.com/adl-lang/adl-go/goadlc

require (
	github.com/adl-lang/adl-go/adl v1.2.0
	github.com/jpillora/opts v1.8.0
)

require (
	github.com/adl-lang/adl-go/goadlc v1.2.0 // indirect
	github.com/mattn/go-zglob v0.0.8 // indirect
	github.com/millergarym/gotmpl v1.2.0 // indirect
	github.com/samber/lo v1.53.0 // indirect
	golang.org/x/mod v0.41.0 // indirect
	golang.org/x/sync v0.23.0 // indirect
	golang.org/x/text v0.22.0 // indirect
)

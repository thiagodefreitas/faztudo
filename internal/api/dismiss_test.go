package api

import (
	"context"
	"net/http"
	"testing"

	"github.com/thiagodefreitas/faztudo/internal/domain"
	"github.com/thiagodefreitas/faztudo/internal/events"
)

func TestDismissRunHTTPAndRebuild(t *testing.T) {
	f := newThreadFixture(t)
	ctx := context.Background()
	for _, state := range []domain.RunState{domain.RunFailed, domain.RunDone, domain.RunRunning} {
		run := domain.Run{ID: string(state), ChannelID: f.team.ID, AgentID: f.coder.ID, State: state}
		if _, err := f.h.Store.Append(ctx, events.Draft{Type: events.RunCreated, Actor: events.System, ChannelID: f.team.ID, Payload: run}); err != nil {
			t.Fatal(err)
		}
	}
	for _, id := range []string{"done", "running"} {
		f.do(t, "POST", "/api/v1/runs/"+id+"/dismiss", "", 409, nil)
	}
	f.h.actorForRequest = func(*http.Request) (domain.Member, error) { return f.coder, nil }
	f.do(t, "POST", "/api/v1/runs/failed/dismiss", "", 403, nil)
	f.h.actorForRequest = nil
	var first, again domain.Run
	f.do(t, "POST", "/api/v1/runs/failed/dismiss", "", 200, &first)
	f.do(t, "POST", "/api/v1/runs/failed/dismiss", "", 200, &again)
	if first.State != domain.RunFailed || first.DismissedAt == nil || first.DismissedBy != f.human.ID || !first.DismissedAt.Equal(*again.DismissedAt) {
		t.Fatalf("dismissal changed on repeat: %+v %+v", first, again)
	}
	if err := f.h.Store.Rebuild(ctx); err != nil {
		t.Fatal(err)
	}
	rebuilt, err := f.h.Store.Run(ctx, "failed")
	if err != nil || rebuilt.DismissedAt == nil || !rebuilt.DismissedAt.Equal(*first.DismissedAt) || rebuilt.State != domain.RunFailed {
		t.Fatalf("rebuild lost dismissal: %+v %v", rebuilt, err)
	}
}

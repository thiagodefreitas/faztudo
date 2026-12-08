package app

import (
	"context"
	"testing"

	"github.com/thiagodefreitas/faztudo/internal/domain"
	"github.com/thiagodefreitas/faztudo/internal/events"
)

func TestDismissTaskAlsoDismissesFailedRuns(t *testing.T) {
	f := newTaskFixture(t)
	ctx := context.Background()
	task := domain.Task{ID: "task", ChannelID: f.general.ID, Status: domain.TaskFailed, RunIDs: []string{"failed", "done"}}
	for _, draft := range []events.Draft{
		{Type: events.TaskCreated, Actor: events.System, ChannelID: f.general.ID, Payload: task},
		{Type: events.RunCreated, Actor: events.System, ChannelID: f.general.ID, Payload: domain.Run{ID: "failed", ChannelID: f.general.ID, State: domain.RunFailed}},
		{Type: events.RunCreated, Actor: events.System, ChannelID: f.general.ID, Payload: domain.Run{ID: "done", ChannelID: f.general.ID, State: domain.RunDone}},
	} {
		if _, err := f.s.Append(ctx, draft); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := f.app.DismissTask(ctx, f.coder, task.ID); err == nil {
		t.Fatal("agent dismissed task")
	}
	for _, status := range []domain.TaskStatus{domain.TaskDone, domain.TaskRunning} {
		other := task
		other.Status = status
		if _, err := f.s.Append(ctx, events.Draft{Type: events.TaskUpdated, Actor: events.System, ChannelID: task.ChannelID, Payload: other}); err != nil {
			t.Fatal(err)
		}
		if _, err := f.app.DismissTask(ctx, f.human, task.ID); err == nil {
			t.Fatalf("dismissed %s task", status)
		}
	}
	if _, err := f.s.Append(ctx, events.Draft{Type: events.TaskUpdated, Actor: events.System, ChannelID: task.ChannelID, Payload: task}); err != nil {
		t.Fatal(err)
	}
	first, err := f.app.DismissTask(ctx, f.human, task.ID)
	if err != nil {
		t.Fatal(err)
	}
	again, err := f.app.DismissTask(ctx, f.human, task.ID)
	if err != nil {
		t.Fatal(err)
	}
	if first.DismissedAt == nil || first.DismissedBy != f.human.ID || !first.DismissedAt.Equal(*again.DismissedAt) {
		t.Fatalf("bad task dismissal: %+v %+v", first, again)
	}
	failed, err := f.s.Run(ctx, "failed")
	if err != nil || failed.DismissedAt == nil || failed.State != domain.RunFailed {
		t.Fatalf("failed run: %+v %v", failed, err)
	}
	done, err := f.s.Run(ctx, "done")
	if err != nil || done.DismissedAt != nil {
		t.Fatalf("done run: %+v %v", done, err)
	}
	if err := f.s.Rebuild(ctx); err != nil {
		t.Fatal(err)
	}
	rebuilt, err := f.s.Task(ctx, task.ID)
	if err != nil || rebuilt.DismissedAt == nil || !rebuilt.DismissedAt.Equal(*first.DismissedAt) {
		t.Fatalf("rebuild task: %+v %v", rebuilt, err)
	}
	rebuiltRun, err := f.s.Run(ctx, "failed")
	if err != nil || rebuiltRun.DismissedAt == nil {
		t.Fatalf("rebuild run: %+v %v", rebuiltRun, err)
	}
}

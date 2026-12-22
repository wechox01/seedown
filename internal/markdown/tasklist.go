package markdown

import (
	gast "github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/renderer"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"

	extast "github.com/yuin/goldmark/extension/ast"
)

// taskListStyler adds the class names the preview stylesheet expects
// (.task-list-item on the item, see src/style.css); goldmark's task
// list extension emits plain items.
type taskListStyler struct{}

func (taskListStyler) Transform(doc *gast.Document, _ text.Reader, _ parser.Context) {
	_ = gast.Walk(doc, func(n gast.Node, entering bool) (gast.WalkStatus, error) {
		if _, ok := n.(*extast.TaskCheckBox); ok && entering {
			for parent := n.Parent(); parent != nil; parent = parent.Parent() {
				if item, ok := parent.(*gast.ListItem); ok {
					addClass(item, "task-list-item")
					break
				}
			}
		}
		return gast.WalkContinue, nil
	})
}

// addClass appends a class to a node's class attribute.
func addClass(n gast.Node, class string) {
	classValue := class
	if existing, ok := n.AttributeString("class"); ok {
		switch v := existing.(type) {
		case []byte:
			classValue = string(v) + " " + class
		case string:
			classValue = v + " " + class
		}
	}
	n.SetAttributeString("class", classValue)
}

// taskRenderer renders checkboxes with the class the stylesheet
// expects (.task-list-item-checkbox); goldmark emits none.
type taskRenderer struct{}

func (r taskRenderer) RegisterFuncs(reg renderer.NodeRendererFuncRegisterer) {
	reg.Register(extast.KindTaskCheckBox, r.renderTaskCheckBox)
}

func (taskRenderer) renderTaskCheckBox(w util.BufWriter, _ []byte, node gast.Node, entering bool) (gast.WalkStatus, error) {
	if !entering {
		return gast.WalkContinue, nil
	}
	_, _ = w.WriteString(`<input class="task-list-item-checkbox"`)
	if node.(*extast.TaskCheckBox).IsChecked {
		_, _ = w.WriteString(` checked=""`)
	}
	_, _ = w.WriteString(` disabled="" type="checkbox"> `)
	return gast.WalkContinue, nil
}

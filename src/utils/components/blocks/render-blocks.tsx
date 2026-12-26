import { type EditableComponentType } from './utils/types';
import { AnnotationLinkProvider } from '../event-page/annotation-provider';
import { components } from './utils/components';
import { DirtyComponent } from '../edit/dirty-component';
import {
  DirtyDraggableListComponent,
  DraggableListComponent,
} from '../base/draggable-list';

type RenderBlocksProps = {
  isNew?: boolean;
  items: EditableComponentType[];
  onReorder: (items: EditableComponentType[]) => void;
};
/** The blocks of an essay in the editor. See RenderPage for published essays. */
export const RenderBlocks = ({
  isNew = false,
  items,
  onReorder,
}: RenderBlocksProps) => {
  return (
    <AnnotationLinkProvider>
      <RenderEditableBlocks items={items} isNew={isNew} onReorder={onReorder} />
    </AnnotationLinkProvider>
  );
};

const RenderBlock = (props: EditableComponentType & { isNew: boolean }) => {
  const Component = components.find((x) => x.label == props.type);
  if (!Component) {
    throw new Error(`Component ${props.type} not found`);
  }
  const { type: _, id, ...rest } = props;
  const isNew = id < 0;
  return (
    <div
      data-testid={`custom-component-editable-${id}`}
      role="custom-component-editable"
    >
      {props.isNew ? (
        <Component.editable {...rest} />
      ) : (
        <DirtyComponent
          key={id}
          as={Component.editable}
          {...rest}
          dirty={isNew}
          overrideDelete={isNew}
          showCancel={!isNew}
        ></DirtyComponent>
      )}
    </div>
  );
};

type RenderEditableBlocksProps = {
  items: EditableComponentType[];
  isNew: boolean;
  onReorder: (items: EditableComponentType[]) => void;
};
const RenderEditableBlocks = ({
  items,
  isNew,
  onReorder,
}: RenderEditableBlocksProps) => {
  const Component = isNew
    ? DraggableListComponent
    : DirtyDraggableListComponent;
  return (
    <>
      <Component id="editable-components" items={items} onReorder={onReorder}>
        {(item) => <RenderBlock {...item} isNew={isNew} />}
      </Component>
    </>
  );
};

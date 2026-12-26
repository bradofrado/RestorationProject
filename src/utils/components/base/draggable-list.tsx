'use client';

import React, { useEffect, useState } from 'react';
import {
  Draggable,
  DragDropContext,
  Droppable,
  type DroppableProps,
  type DraggableProps,
  type DropResult,
} from '@hello-pangea/dnd';
import { type Replace, type ReplaceWithName } from '~/utils/utils';

export const DroppableComponent = ({
  children,
  className,
  ...props
}: Replace<DroppableProps, 'children', React.ReactNode> & {
  className?: string;
}) => {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const animation = requestAnimationFrame(() => setEnabled(true));

    return () => {
      cancelAnimationFrame(animation);
      setEnabled(false);
    };
  }, []);

  if (!enabled) {
    return null;
  }

  return (
    <Droppable
      isDropDisabled={false}
      isCombineEnabled={false}
      ignoreContainerClipping={false}
      {...props}
    >
      {(provided) => (
        <div
          ref={provided.innerRef}
          {...provided.droppableProps}
          className={className}
        >
          {children}
          {provided.placeholder}
        </div>
      )}
    </Droppable>
  );
};

type DraggableComponentProps = ReplaceWithName<
  Replace<DraggableProps, 'children', React.ReactNode>,
  'draggableId',
  { id: string }
>;
export const DraggableComponent = ({
  children,
  id,
  ...rest
}: DraggableComponentProps) => {
  return (
    <>
      <Draggable key={id} draggableId={`${id}`} {...rest}>
        {(provided) => (
          <div
            {...provided.draggableProps}
            {...provided.dragHandleProps}
            ref={provided.innerRef}
          >
            {children}
          </div>
        )}
      </Draggable>
    </>
  );
};

type DroppableContextProps<T> = {
  onReorder: (items: T[]) => void;
  id: string;
  children: React.ReactNode;
  items: T[];
  className?: string;
};
export const DroppableContext = <T,>({
  onReorder,
  id,
  children,
  items,
  className,
}: DroppableContextProps<T>) => {
  const handleOnDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const copy = [...items];
    const [orderedTodo] = copy.splice(result.source.index, 1);
    if (!orderedTodo) throw new Error('No ordered :(');
    copy.splice(result.destination.index, 0, orderedTodo);
    onReorder(copy);
  };
  return (
    <>
      <DragDropContext onDragEnd={handleOnDragEnd}>
        <DroppableComponent droppableId={id} className={className}>
          {children}
        </DroppableComponent>
      </DragDropContext>
    </>
  );
};

import { useState, useEffect } from 'react';
import { GripVertical } from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { supabase } from '../../services/supabase';
import { toast } from 'sonner';
import { PageHead, Modal } from '../staff/ui';
import { BTN, BTN_2, CARD, INPUT, LABEL } from '../staff/styles';

const STATUSES = ['idea', 'planning', 'in_progress', 'done'];

const STATUS_CONFIG = {
  idea: { label: 'Idea' },
  planning: { label: 'Planning' },
  in_progress: { label: 'In progress' },
  done: { label: 'Done' }
};

const DirectorPlanner = () => {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [formData, setFormData] = useState({ title: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    fetchPlans();
  }, []);

  const fetchPlans = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('director_plans')
        .select('*')
        .order('position', { ascending: true })
        .order('created_at', { ascending: false });

      if (error) throw error;
      setPlans(data || []);
    } catch (error) {
      console.error('Error fetching plans:', error);
      toast.error('Failed to load plans');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormData({ title: '', notes: '' });
    setEditingPlan(null);
  };

  const openCreateModal = () => {
    resetForm();
    setModalOpen(true);
  };

  const openEditModal = (plan) => {
    setEditingPlan(plan);
    setFormData({ title: plan.title, notes: plan.notes || '' });
    setModalOpen(true);
  };

  const createPlan = async () => {
    if (!formData.title.trim()) return;
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const ideaCount = plans.filter(p => p.status === 'idea').length;
      const { error } = await supabase
        .from('director_plans')
        .insert({
          title: formData.title.trim(),
          notes: formData.notes.trim(),
          status: 'idea',
          created_by: user.id,
          position: ideaCount
        });
      if (error) throw error;
      toast.success('Task added');
      setModalOpen(false);
      resetForm();
      fetchPlans();
    } catch (error) {
      console.error('Error creating plan:', error);
      toast.error('Failed to create plan');
    } finally {
      setSaving(false);
    }
  };

  const updatePlan = async () => {
    if (!formData.title.trim() || !editingPlan) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('director_plans')
        .update({
          title: formData.title.trim(),
          notes: formData.notes.trim()
        })
        .eq('id', editingPlan.id);
      if (error) throw error;
      toast.success('Task saved');
      setModalOpen(false);
      resetForm();
      fetchPlans();
    } catch (error) {
      console.error('Error updating plan:', error);
      toast.error('Failed to update plan');
    } finally {
      setSaving(false);
    }
  };

  const deletePlan = async (planId) => {
    if (!window.confirm('Delete this task?')) return;
    setDeletingId(planId);
    try {
      const { error } = await supabase
        .from('director_plans')
        .delete()
        .eq('id', planId);
      if (error) throw error;
      setPlans(prev => prev.filter(p => p.id !== planId));
    } catch (error) {
      console.error('Error deleting plan:', error);
      toast.error('Failed to delete plan');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (editingPlan) {
      updatePlan();
    } else {
      createPlan();
    }
  };

  const onDragEnd = async (result) => {
    const { source, destination, draggableId } = result;
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;

    const sourceStatus = source.droppableId;
    const destStatus = destination.droppableId;
    const destIndex = destination.index;

    const plansCopy = plans.map(p => ({ ...p }));
    const draggedPlan = plansCopy.find(p => p.id === draggableId);
    if (!draggedPlan) return;

    draggedPlan.status = destStatus;

    const destItems = plansCopy
      .filter(p => p.status === destStatus && p.id !== draggableId)
      .sort((a, b) => a.position - b.position);

    destItems.splice(destIndex, 0, draggedPlan);
    destItems.forEach((item, idx) => { item.position = idx; });

    if (sourceStatus !== destStatus) {
      const sourceItems = plansCopy
        .filter(p => p.status === sourceStatus && p.id !== draggableId)
        .sort((a, b) => a.position - b.position);
      sourceItems.forEach((item, idx) => { item.position = idx; });
    }

    setPlans([...plansCopy]);

    try {
      const updates = destItems.map(item => ({
        id: item.id, status: item.status, position: item.position
      }));

      if (sourceStatus !== destStatus) {
        plansCopy
          .filter(p => p.status === sourceStatus)
          .sort((a, b) => a.position - b.position)
          .forEach((item, idx) => {
            updates.push({ id: item.id, status: item.status, position: idx });
          });
      }

      await Promise.all(
        updates.map(u =>
          supabase
            .from('director_plans')
            .update({ status: u.status, position: u.position })
            .eq('id', u.id)
        )
      );
    } catch (error) {
      console.error('Error updating positions:', error);
      toast.error('Failed to save changes');
      fetchPlans();
    }
  };

  const close = () => { setModalOpen(false); resetForm(); };

  return (
    <>
      <PageHead title="Planner" sub="Your own list of school projects. Drag a card to move it.">
        <button onClick={openCreateModal} className={BTN}>Add task</button>
      </PageHead>

      {loading ? (
        <p className="mt-6 text-sm text-gray-500">Loading…</p>
      ) : (
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {STATUSES.map((status) => {
              const list = plans.filter((p) => p.status === status).sort((a, b) => a.position - b.position);
              return (
                <div key={status} className="flex min-w-0 flex-col">
                  <p className="mb-2 px-1 text-xs font-medium text-gray-500">{STATUS_CONFIG[status].label} · {list.length}</p>
                  <Droppable droppableId={status}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={`min-h-[140px] flex-1 space-y-2 overflow-y-auto rounded-lg p-1 ${snapshot.isDraggingOver ? 'bg-gray-100' : 'bg-gray-50'}`}
                        style={{ maxHeight: '65vh' }}
                      >
                        {list.map((plan, index) => (
                          <Draggable key={plan.id} draggableId={plan.id} index={index}>
                            {(drag, snap) => (
                              <div
                                ref={drag.innerRef}
                                {...drag.draggableProps}
                                className={`${CARD} group p-3 ${snap.isDragging ? 'shadow-lg' : ''} ${status === 'done' ? 'text-gray-500' : ''}`}
                              >
                                <div className="flex items-start gap-2">
                                  <div {...drag.dragHandleProps} className="flex-none cursor-grab pt-0.5 text-gray-300 hover:text-gray-500" aria-label="Drag">
                                    <GripVertical className="h-3.5 w-3.5" />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium leading-snug">{plan.title}</p>
                                    {plan.notes && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-gray-500">{plan.notes}</p>}
                                  </div>
                                </div>
                                <div className="mt-2 flex justify-end gap-3 text-xs text-gray-400 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                                  <button onClick={() => openEditModal(plan)} className="hover:text-gray-900">Edit</button>
                                  <button onClick={() => deletePlan(plan.id)} disabled={deletingId === plan.id} className="hover:text-red-700">Delete</button>
                                </div>
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}
                        {list.length === 0 && !snapshot.isDraggingOver && <p className="py-8 text-center text-xs text-gray-400">Empty</p>}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </DragDropContext>
      )}

      {modalOpen && (
        <Modal title={editingPlan ? 'Edit task' : 'Add task'} onClose={close}
          footer={(
            <>
              <button type="button" onClick={close} className={BTN_2}>Cancel</button>
              <button type="button" onClick={handleSubmit} disabled={!formData.title.trim() || saving} className={BTN}>{saving ? 'Saving…' : 'Save'}</button>
            </>
          )}>
          <label className="block"><span className={LABEL}>Title</span>
            <input value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} className={INPUT} autoFocus />
          </label>
          <label className="block"><span className={LABEL}>Notes</span>
            <textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={4} className={INPUT} />
          </label>
        </Modal>
      )}
    </>
  );
};

export default DirectorPlanner;

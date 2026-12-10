'use client';

import React, { useEffect, useState } from 'react';
import { X, Phone, Mail, Plus, Trash2, UserCheck, Loader2, Shield } from 'lucide-react';
import api from '@/lib/axios';
import { useAlert } from '@/components/AlertProvider/AlertContext';

interface StudentContactsModalProps {
    isOpen: boolean;
    onClose: () => void;
    hubId: string;
    student: { id: string | number; name: string } | null;
    onContactsChanged?: () => void;
}

export default function StudentContactsModal({
    isOpen,
    onClose,
    hubId,
    student,
    onContactsChanged
}: StudentContactsModalProps) {
    const { showAlert } = useAlert();
    const [contacts, setContacts] = useState<ParentContact[]>([]);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    // Add form state
    const [name, setName] = useState('');
    const [parentRole, setParentRole] = useState<ParentRoleType>('Mother');
    const [contactType, setContactType] = useState<ParentContactType>('Email');
    const [contactValue, setContactValue] = useState('');
    const [isPrimary, setIsPrimary] = useState(true);

    const fetchContacts = async () => {
        if (!student) return;
        setLoading(true);
        try {
            const res = await api.get(`/hub/${hubId}/students/${student.id}/contacts`);
            setContacts(res.data?.contacts || []);
        } catch (err: any) {
            console.error('Failed to load contacts:', err);
            showAlert(err?.response?.data?.message || 'Failed to load parent contacts', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (isOpen && student) {
            fetchContacts();
            setName('');
            setContactValue('');
            setParentRole('Mother');
            setContactType('Email');
            setIsPrimary(true);
        }
    }, [isOpen, student?.id]);

    if (!isOpen || !student) return null;

    const handleAddContact = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim() || !contactValue.trim()) {
            showAlert('Please fill in both parent name and contact info.', 'error');
            return;
        }
        setSubmitting(true);
        try {
            await api.post(`/hub/${hubId}/students/${student.id}/contacts`, {
                name: name.trim(),
                parentRole,
                contactType,
                contact: contactValue.trim(),
                isPrimary
            });
            showAlert('Parent contact added.', 'success');
            setName('');
            setContactValue('');
            await fetchContacts();
            onContactsChanged?.();
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to add contact.', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (contactId: number) => {
        try {
            await api.delete(`/hub/${hubId}/students/${student.id}/contacts/${contactId}`);
            showAlert('Contact removed.', 'success');
            await fetchContacts();
            onContactsChanged?.();
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to delete contact.', 'error');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={onClose} />

            <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
                    <div>
                        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                            <UserCheck className="w-5 h-5 text-indigo-600" />
                            Parent & Guardian Contacts
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Student: <span className="font-semibold text-slate-700">{student.name}</span> (ID: {student.id})
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                    {/* Existing Contacts List */}
                    <div className="space-y-2.5">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            Saved Contacts ({contacts.length})
                        </h3>

                        {loading ? (
                            <div className="flex items-center justify-center py-8 text-slate-400">
                                <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading contacts...
                            </div>
                        ) : contacts.length === 0 ? (
                            <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 text-slate-400 text-sm">
                                No parent contacts recorded yet. Add an Email below so invoices and VietQR receipts can be sent automatically.
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {contacts.map((c) => (
                                    <div
                                        key={c.contact_id}
                                        className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-white hover:border-indigo-200 transition-colors"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                                c.contact_type === 'Email'
                                                    ? 'bg-blue-50 text-blue-600'
                                                    : 'bg-emerald-50 text-emerald-600'
                                            }`}>
                                                {c.contact_type === 'Email' ? <Mail className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-semibold text-sm text-slate-900">{c.name}</span>
                                                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                                        {c.parent_role}
                                                    </span>
                                                    {Boolean(c.is_primary) && (
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                            <Shield className="w-2.5 h-2.5" /> Primary
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-slate-600 font-mono truncate mt-0.5">{c.contact}</p>
                                            </div>
                                        </div>

                                        <button
                                            onClick={() => handleDelete(c.contact_id)}
                                            className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                            title="Remove Contact"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Add New Contact Form */}
                    <form onSubmit={handleAddContact} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                            <Plus className="w-3.5 h-3.5 text-indigo-600" />
                            Add New Parent Contact
                        </h3>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1">Parent / Guardian Name *</label>
                                <input
                                    type="text"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="e.g., Nguyen Thi Lan"
                                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1">Parent Role</label>
                                <select
                                    value={parentRole}
                                    onChange={(e) => setParentRole(e.target.value as ParentRoleType)}
                                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                >
                                    <option value="Mother">Mother</option>
                                    <option value="Father">Father</option>
                                    <option value="Guardian">Guardian</option>
                                    <option value="Other">Other</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1">Contact Type</label>
                                <select
                                    value={contactType}
                                    onChange={(e) => setContactType(e.target.value as ParentContactType)}
                                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                >
                                    <option value="Email">Email</option>
                                    <option value="Phone">Phone (SĐT)</option>
                                </select>
                            </div>
                            <div className="sm:col-span-2">
                                <label className="block text-xs font-medium text-slate-600 mb-1">
                                    {contactType === 'Email' ? 'Email Address *' : 'Phone Number *'}
                                </label>
                                <input
                                    type={contactType === 'Email' ? 'email' : 'text'}
                                    value={contactValue}
                                    onChange={(e) => setContactValue(e.target.value)}
                                    placeholder={contactType === 'Email' ? 'parent@example.com' : '0901234567'}
                                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={isPrimary}
                                    onChange={(e) => setIsPrimary(e.target.checked)}
                                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                />
                                Mark as primary contact
                            </label>

                            <button
                                type="submit"
                                disabled={submitting}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors disabled:opacity-50 cursor-pointer"
                            >
                                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                                Add Contact
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}

'use client';

import { useAlert } from '@/components/AlertProvider/AlertContext';
import Badge from '@/components/Badge/Badge';
import Button from '@/components/Button/Button';
import HeaderAvatar from '@/components/HeaderAvatar/HeaderAvatar';
import IconButton from '@/components/IconButton/IconButton';
import SearchBar from '@/components/SearchBar/SearchBar';
import Selection, { Option } from '@/components/Selection/Selection';
import { useGetClassSimpleByHubId } from '@/hooks/useGetClassSimpleByHubId';
import { useGetStudentsListWithClassByHubId } from '@/hooks/useGetStudentsListWithClassByHubId';
import { usePagination } from '@/hooks/usePagination';
import { newStudentInHub } from '@/lib/api/newStudentInHub';
import { ClassDataSimple } from '@/types/ClassData';
import { AlertCircle, CheckCircle2, Download, Filter, GraduationCap, Loader2, Mail, Phone, UserPlus, Users } from 'lucide-react';
import { useParams } from 'next/navigation';
import React, { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query';
import NewStudentInHubModal from '@/components/NewStudentInHubModal/NewStudentInHubModal';
import StudentContactsModal from '@/components/StudentContactsModal/StudentContactsModal';
export default function StudentsManagement() {

    const { hub_id } = useParams();
    const { showAlert } = useAlert();
    const queryClient = useQueryClient();
    const [filterClass, setFilterClass] = useState('All');
    const [filterStatus, setFilterStatus] = useState('All');
    const [contactsModalStudent, setContactsModalStudent] = useState<{ id: string | number; name: string } | null>(null);

    const {
        page, setPage, limit, offset, search, setSearch, debouncedSearch
    } = usePagination([filterStatus, filterClass]);

    const { data: students = [], isLoading, isError, error }
        = useGetStudentsListWithClassByHubId(hub_id as string, offset, limit, debouncedSearch, filterStatus, filterClass);
    const { data: classes = [] } = useGetClassSimpleByHubId(hub_id as string);

    const classOptions: Option[] = useMemo(() => {
        let options: Option[] = [{
            label: 'All',
            value: 'All'
        }];

        classes.forEach((cls: ClassDataSimple) => {
            options.push({
                label: cls.name,
                value: cls.id
            });
        });

        return options;

    }, [classes]);

    const [openNewStudentInHubModal, setOpenNewStudentInHubModal] = useState(false);

    const newStudent = async (newStudentForm: StudentInputDto) => {
        try {
            const newStudentIdRes = await newStudentInHub(newStudentForm, hub_id as string);
            queryClient.invalidateQueries({ queryKey: ['all_student_list_by_hub_id', hub_id] });
            queryClient.invalidateQueries({ queryKey: ['students_list_with_class_by_hub_id'] });
            showAlert("New student added successfully", "success");
        } catch (error) {
            console.error("Error adding new student:", error);
            showAlert("Error adding new student", "error");
        } finally {
            setOpenNewStudentInHubModal(false);
        }
    }

    const getStatusStyle = (status: StudentStatus) => {
        switch (status) {
            case 'Studying': return 'bg-emerald-100 text-emerald-700 border-emerald-200';
            case 'Finished': return 'bg-slate-100 text-slate-700 border-slate-200';
            default: return 'bg-gray-100 text-gray-700';
        }
    };

    const getStatusIcon = (status: StudentStatus) => {
        switch (status) {
            case 'Studying': return <CheckCircle2 className="w-3 h-3 mr-1" />;
            case 'Finished': return <AlertCircle className="w-3 h-3 mr-1" />;
            default: return null;
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 p-4 md:p-8">
            {/* ERP Header Section */}
            <div className="max-w-7xl mx-auto mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                        <GraduationCap className="text-indigo-600" />
                        Student Directory
                    </h1>
                    <p className="text-slate-500 text-sm">Manage student profiles, enrollments, and academic status.</p>
                </div>

                <div className="flex items-center gap-3">
                    <Button
                        title='Export CSV'
                        onClick={() => { }}
                        color='white'
                        icon={Download}
                    />

                    <Button
                        title='Add Student'
                        onClick={() => setOpenNewStudentInHubModal(true)}
                        color='blue'
                        icon={UserPlus}
                    />
                </div>
            </div>

            {/* Stats Overview Bar */}
            {/* <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">Total Students</p>
                    <p className="text-2xl font-bold text-slate-900">{students.length}</p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">Active Enrollment</p>
                    <p className="text-2xl font-bold text-emerald-600">{students.filter(s => s.status === 'Studying').length}</p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">Avg. Attendance</p>
                    <p className="text-2xl font-bold text-indigo-600">92.4%</p>
                </div>
            </div> */}

            {/* Toolbar */}
            <div className="max-w-7xl mx-auto bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row gap-4 items-center justify-between bg-white">
                    <SearchBar
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        search_width_style="medium"
                    />
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-700">Filter by class</span>
                        <Selection
                            value={filterClass}
                            placeholder="Filter by class"
                            options={classOptions}
                            onChange={(value) => setFilterClass(value)}
                        />
                    </div>
                    <div className="flex items-center gap-2 w-full md:w-auto">
                        <Filter className="text-slate-400 w-4 h-4 mr-1" />
                        <select
                            className="bg-slate-50 border border-slate-200 text-slate-700 text-sm rounded-lg focus:ring-indigo-500 focus:border-indigo-500 block p-2 transition-all"
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                        >
                            <option value="Studying">Studying</option>
                            <option value="Finished">Finished</option>
                            <option value="All">All</option>
                        </select>
                    </div>
                </div>

                {/* Responsive Table */}
                <div className="overflow-x-auto min-h-[300px] relative">
                    {isLoading && (
                        <div className="absolute inset-0 bg-white/50 backdrop-blur-[1px] z-10 flex items-center justify-center">
                            <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
                        </div>
                    )}

                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50/50 text-slate-500 text-xs font-semibold uppercase">
                                <th className="px-6 py-4 border-b border-slate-100">Student Info</th>
                                <th className="px-6 py-4 border-b border-slate-100">Classes</th>
                                <th className="px-6 py-4 border-b border-slate-100">Status</th>
                                <th className="px-6 py-4 border-b border-slate-100">Contact</th>
                                <th className="px-6 py-4 border-b border-slate-100 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {students.length > 0 ? students.map((student) => (
                                <tr key={student.id} className="hover:bg-slate-50/80 transition-colors">
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-3">
                                            <HeaderAvatar name={student.name} key={student.id} />
                                            <div className="text-sm font-semibold text-slate-900">{student.name}</div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="flex flex-wrap min-w-[100px] items-center gap-3">
                                            {student.classes?.map((cls: any) => (
                                                <Badge key={cls.class_id} bg_clr="bg-blue-500" title={cls.class_name} />
                                            ))}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusStyle(student.status)}`}>
                                            {getStatusIcon(student.status)}
                                            {student.status || 'Active'}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="space-y-1">
                                            <div className="flex items-center gap-2">
                                                <Phone className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                                <span className="text-xs text-slate-700 font-medium">{student.phone_number || '---.---.---'}</span>
                                            </div>
                                            {student.email && (
                                                <div className="flex items-center gap-2">
                                                    <Mail className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                                    <span className="text-xs text-slate-600 truncate max-w-[180px]">{student.email}</span>
                                                </div>
                                            )}
                                            {Array.isArray(student.parent_contacts) && student.parent_contacts.length > 2 && (
                                                <span className="inline-block text-[10px] text-indigo-600 font-semibold">
                                                    +{student.parent_contacts.length - 2} more contact(s)
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <button
                                            type="button"
                                            onClick={() => setContactsModalStudent({ id: student.id, name: student.name })}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer"
                                            title="Manage Parent Contacts"
                                        >
                                            <Users className="w-3.5 h-3.5" />
                                            <span>Contacts ({student.parent_contacts?.length || 0})</span>
                                        </button>
                                    </td>
                                </tr>
                            )) : !isLoading && (
                                <tr>
                                    <td colSpan={4} className="px-6 py-12 text-center text-slate-400">No students found.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination Footer */}
                <div className="p-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/30">
                    <div className="text-sm text-slate-500">
                        Page <span className="font-semibold text-slate-700">{page}</span>
                    </div>
                    <div className="flex gap-2">
                        <button
                            onClick={() => setPage(prev => Math.max(prev - 1, 1))}
                            disabled={page === 1 || isLoading}
                            className="px-4 py-1.5 text-sm font-medium border border-slate-200 rounded-lg bg-white disabled:opacity-50 hover:bg-slate-50 transition-colors"
                        >
                            Previous
                        </button>
                        <button
                            onClick={() => setPage(prev => prev + 1)}
                            disabled={students.length < limit || isLoading}
                            className="px-4 py-1.5 text-sm font-medium border border-slate-200 rounded-lg bg-white disabled:opacity-50 hover:bg-slate-50 transition-colors"
                        >
                            Next
                        </button>
                    </div>
                </div>
            </div>

            <NewStudentInHubModal
                availableClassDatas={classes}
                isOpen={openNewStudentInHubModal}
                onClose={() => setOpenNewStudentInHubModal(false)}
                onSubmit={newStudent}
            />

            <StudentContactsModal
                isOpen={!!contactsModalStudent}
                onClose={() => setContactsModalStudent(null)}
                hubId={hub_id as string}
                student={contactsModalStudent}
                onContactsChanged={() => {
                    queryClient.invalidateQueries({ queryKey: ['all_student_list_by_hub_id', hub_id] });
                    queryClient.invalidateQueries({ queryKey: ['students_list_with_class_by_hub_id'] });
                    window.dispatchEvent(new Event('focus'));
                }}
            />
        </div>
    );
}
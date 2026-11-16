'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  isSameMonth, 
  isToday
} from 'date-fns'
import { ChevronLeft, ChevronRight, Filter, Key, Home, Loader2 } from 'lucide-react'
import { getCalendarEvents, CalendarEvent } from '@/app/actions/calendar'

export default function CalendarPage() {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [view, setView] = useState<'month' | 'list'>('month')
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    async function loadEvents() {
      setIsLoading(true)
      const data = await getCalendarEvents()
      setEvents(data)
      setIsLoading(false)
    }
    loadEvents()
  }, [])

  const monthStart = startOfMonth(currentDate)
  const monthEnd = endOfMonth(currentDate)
  
  // To keep simple grid math, we pad the start to Sunday and end to Saturday.
  const startDate = new Date(monthStart)
  startDate.setDate(startDate.getDate() - startDate.getDay())
  
  const endDate = new Date(monthEnd)
  if (endDate.getDay() !== 6) {
    endDate.setDate(endDate.getDate() + (6 - endDate.getDay()))
  }

  const calendarDays = eachDayOfInterval({ start: startDate, end: endDate })

  const handlePrev = () => setCurrentDate(subMonths(currentDate, 1))
  const handleNext = () => setCurrentDate(addMonths(currentDate, 1))
  const handleToday = () => setCurrentDate(new Date())

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12 h-full flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-brand-black">Calendar</h1>
        
        <div className="flex items-center gap-3">
          <div className="bg-gray-100 p-1 rounded-lg flex items-center">
            <button 
              onClick={() => setView('month')}
              className={`px-4 py-1.5 text-sm font-medium rounded-md ${view === 'month' ? 'bg-white shadow-sm text-brand-black' : 'text-gray-500'}`}
            >
              Month
            </button>
            <button 
              onClick={() => setView('list')}
              className={`px-4 py-1.5 text-sm font-medium rounded-md ${view === 'list' ? 'bg-white shadow-sm text-brand-black' : 'text-gray-500'}`}
            >
              List
            </button>
          </div>
          
          <button className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">
            <Filter className="w-4 h-4" /> Filters
          </button>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden flex-1 flex flex-col">
        {/* Calendar Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h2 className="text-xl font-semibold text-brand-black">
              {format(currentDate, 'MMMM yyyy')}
            </h2>
            {isLoading && <Loader2 className="w-5 h-5 text-brand-gold animate-spin" />}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handleToday} className="px-3 py-1.5 text-sm border rounded-md hover:bg-gray-50 font-medium text-brand-black">
              Today
            </button>
            <div className="flex items-center border rounded-md overflow-hidden">
              <button onClick={handlePrev} className="p-2 hover:bg-gray-50"><ChevronLeft className="w-5 h-5" /></button>
              <div className="w-px h-5 bg-gray-200"></div>
              <button onClick={handleNext} className="p-2 hover:bg-gray-50"><ChevronRight className="w-5 h-5" /></button>
            </div>
          </div>
        </div>

        {view === 'month' ? (
          <div className="flex-1 flex flex-col">
            {/* Weekdays */}
            <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className="py-2 text-center text-xs font-semibold text-text-muted">
                  {day}
                </div>
              ))}
            </div>
            
            {/* Days Grid */}
            <div className="grid grid-cols-7 flex-1 auto-rows-fr">
              {calendarDays.map((day, idx) => {
                const dayStr = format(day, 'yyyy-MM-dd')
                const dayEvents = events.filter(e => e.date === dayStr)
                const isCurrentMonth = isSameMonth(day, currentDate)
                const isTodayDate = isToday(day)

                return (
                  <div 
                    key={dayStr} 
                    className={`min-h-[120px] p-2 border-b border-r border-gray-100 ${!isCurrentMonth ? 'bg-gray-50/50' : 'bg-white'} ${idx % 7 === 6 ? 'border-r-0' : ''}`}
                  >
                    <div className="flex justify-between items-center mb-1">
                      <span className={`text-sm font-medium w-7 h-7 flex items-center justify-center rounded-full ${
                        isTodayDate ? 'bg-brand-gold text-brand-black' : 
                        !isCurrentMonth ? 'text-gray-400' : 'text-brand-black'
                      }`}>
                        {format(day, 'd')}
                      </span>
                    </div>
                    
                    <div className="space-y-1">
                      {dayEvents.map(event => (
                        <Link 
                          key={event.id}
                          href={`/dashboard/transactions/${event.txId}`}
                          className={`block px-2 py-1 text-xs rounded shadow-sm border truncate transition-colors ${
                            event.isClosing 
                              ? 'bg-brand-gold text-brand-black border-yellow-500 font-bold hover:bg-brand-gold-hover' 
                              : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          {event.isClosing ? (
                            <span className="flex items-center gap-1">
                              <Key className="w-3 h-3 shrink-0" /> CLOSING: {event.title}
                            </span>
                          ) : (
                            event.title
                          )}
                        </Link>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="p-6">
            {events.length === 0 ? (
              <div className="text-center text-text-muted py-12">
                <Home className="w-12 h-12 mx-auto text-gray-300 mb-4" />
                <p className="text-lg font-medium text-brand-black">No scheduled events</p>
                <p className="text-sm">Important dates and closings will appear chronologically here.</p>
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {[...events]
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((event) => (
                    <li key={event.id} className="py-3 flex items-center justify-between gap-4 hover:bg-gray-50 px-3 rounded-lg transition-colors">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono font-semibold px-2.5 py-1 bg-gray-100 rounded text-brand-black">
                          {event.date}
                        </span>
                        {event.isClosing && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold bg-brand-gold text-brand-black px-2 py-0.5 rounded">
                            <Key className="w-3 h-3" /> CLOSING
                          </span>
                        )}
                        <Link
                          href={`/dashboard/transactions/${event.txId}`}
                          className="text-sm font-medium text-brand-black hover:text-brand-gold hover:underline"
                        >
                          {event.title}
                        </Link>
                      </div>
                      <Link
                        href={`/dashboard/transactions/${event.txId}`}
                        className="text-xs font-semibold text-brand-gold hover:underline shrink-0"
                      >
                        View Transaction →
                      </Link>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
